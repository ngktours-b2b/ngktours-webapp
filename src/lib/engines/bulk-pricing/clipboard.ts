import type { BulkPriceMatrixModel } from "@/lib/engines/bulk-pricing/matrix";
import type { BulkEditablePriceLevel, BulkEditableServiceRow } from "@/types/bulk-pricing";

export const MAX_PASTE_PRICE_MINOR = 100_000_000; // 1,000,000.00 in major units

export type ParsedClipboardCell =
  | { kind: "empty" }
  | { kind: "valid"; minor: number; formatted: string }
  | { kind: "invalid"; reason: string };

export interface PasteAnchor {
  serviceId: string;
  paxType: "adult" | "child";
  paxIndex: number;
}

export interface MatrixPriceRow {
  service: BulkEditableServiceRow;
  paxType: "adult" | "child";
  levelsByPax: Map<number, BulkEditablePriceLevel>;
  configuredPaxIndexes: Set<number>;
}

export interface PlannedPasteCellUpdate {
  rowOffset: number;
  colOffset: number;
  serviceId: string;
  serviceTitle: string;
  pricingRuleId: string;
  currencyCode: string;
  paxIndex: number;
  paxType: "adult" | "child";
  currentAdultMinor: number | null;
  currentChildMinor: number | null;
  previousValueFormatted: string;
  newMinor: number;
  newFormatted: string;
}

export interface PasteValidationIssue {
  rowOffset: number;
  colOffset: number;
  rawValue: string;
  kind: "invalid_value" | "unmappable" | "permission_denied";
  targetLabel: string;
  reason: string;
}

export interface MatrixPastePlan {
  isSingleCell: boolean;
  gridRows: number;
  gridCols: number;
  updates: PlannedPasteCellUpdate[];
  emptyCount: number;
  issues: PasteValidationIssue[];
  canApply: boolean;
}

export type EditedPriceLookup = Record<
  string,
  {
    adult: string;
    child: string;
  }
>;

/**
 * Parses tab/newline-separated spreadsheet clipboard text (Excel, Google Sheets)
 * into a 2D array of raw cell strings while preserving empty cells.
 */
export function parseSpreadsheetClipboard(rawText: string): string[][] {
  if (!rawText) return [];

  // Normalize CRLF / CR to LF
  let normalized = rawText.replace(/\r\n/g, "\n").replace(/\r/g, "\n");

  // Excel & Google Sheets append a single trailing newline on range copy
  if (normalized.endsWith("\n")) {
    normalized = normalized.slice(0, -1);
  }

  if (normalized.length === 0) return [];

  return normalized.split("\n").map((line) =>
    line.split("\t").map((cell) => {
      // Unwrap simple double-quoted Excel cell wrappers if present
      if (cell.length >= 2 && cell.startsWith('"') && cell.endsWith('"')) {
        return cell.slice(1, -1).replace(/""/g, '"');
      }
      return cell;
    }),
  );
}

/**
 * Safely parses a single clipboard cell into minor units.
 *
 * Accepts:
 * - Empty/whitespace → { kind: "empty" }
 * - Plain numbers with up to 2 decimals: "45", "45.5", "45.50"
 * - Standard US/English comma-grouped thousands with optional 2 decimals: "1,250", "1,250.50"
 * - Leading/trailing unambiguous currency symbols/codes: "$45.50", "USD 45.50", "45.50 AED", "€120"
 *
 * Rejects:
 * - Negative numbers ("-10", "(50)")
 * - Ambiguous decimal/thousands formats ("1.250,50", "1,50", "12,34")
 * - More than 2 decimal places ("45.123")
 * - Non-numeric text ("N/A", "Free", "TBD")
 */
export function parseClipboardPriceCell(raw: string): ParsedClipboardCell {
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return { kind: "empty" };
  }

  // Reject accounting negative parentheses like "(50.00)"
  if (/^\(.*\)$/.test(trimmed)) {
    return { kind: "invalid", reason: "Negative prices are not allowed." };
  }

  // Strip optional leading or trailing currency symbol / 3-letter ISO code
  const stripped = trimmed
    .replace(/^(?:[$€£¥₹]|(?:[A-Z]{3})\s+)\s*/i, "")
    .replace(/\s*(?:[$€£¥₹]|(?:\s+[A-Z]{3}))$/i, "")
    .trim();

  if (stripped.length === 0) {
    return { kind: "invalid", reason: "Value contains no numeric amount." };
  }

  if (stripped.startsWith("-")) {
    return { kind: "invalid", reason: "Negative prices are not allowed." };
  }

  // Strictly match either plain decimal OR valid 3-digit comma-grouped thousands
  const isPlainDecimal = /^\d+(?:\.\d{1,2})?$/.test(stripped);
  const isCommaGrouped = /^\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?$/.test(stripped);

  if (!isPlainDecimal && !isCommaGrouped) {
    if (/^\d+\.\d{3,}$/.test(stripped) || /^\d{1,3}(?:,\d{3})+\.\d{3,}$/.test(stripped)) {
      return {
        kind: "invalid",
        reason: "Maximum 2 decimal places allowed.",
      };
    }
    if (stripped.includes(",") && stripped.includes(".")) {
      return {
        kind: "invalid",
        reason: "Ambiguous number/decimal separator format.",
      };
    }
    if (stripped.includes(",")) {
      return {
        kind: "invalid",
        reason: "Ambiguous comma separator (use dot for decimals, e.g. 45.50).",
      };
    }
    return {
      kind: "invalid",
      reason: "Must be a valid non-negative numeric price.",
    };
  }

  const numericStr = stripped.replace(/,/g, "");
  const num = Number(numericStr);
  if (!Number.isFinite(num) || num < 0) {
    return { kind: "invalid", reason: "Must be a valid non-negative numeric price." };
  }

  const minor = Math.round(num * 100);
  if (minor > MAX_PASTE_PRICE_MINOR) {
    return {
      kind: "invalid",
      reason: "Price exceeds maximum allowed value (1,000,000.00).",
    };
  }

  return {
    kind: "valid",
    minor,
    formatted: (minor / 100).toFixed(2),
  };
}

/**
 * Builds the vertical sequence of editable pricing rows (Adult, then Child)
 * across all tours that have configured pricing levels.
 * Non-price rows (Tour Heading, Group Header, Level Sub-header) are excluded.
 */
export function buildEditableMatrixPriceRows(
  model: BulkPriceMatrixModel,
): MatrixPriceRow[] {
  const rows: MatrixPriceRow[] = [];
  for (const section of model.sections) {
    if (section.configuredPaxCount === 0) continue;
    rows.push({
      service: section.service,
      paxType: "adult",
      levelsByPax: section.levelsByPax,
      configuredPaxIndexes: section.configuredPaxIndexes,
    });
    rows.push({
      service: section.service,
      paxType: "child",
      levelsByPax: section.levelsByPax,
      configuredPaxIndexes: section.configuredPaxIndexes,
    });
  }
  return rows;
}

/**
 * Plans and validates a 2D spreadsheet paste anchored at a specific price cell.
 * Never mutates state; callers confirm or cancel based on the returned plan.
 */
export function planMatrixPaste(params: {
  rawText: string;
  model: BulkPriceMatrixModel;
  anchor: PasteAnchor;
  currentEdits: EditedPriceLookup;
  canEdit: boolean;
}): MatrixPastePlan {
  const { rawText, model, anchor, currentEdits, canEdit } = params;
  const grid = parseSpreadsheetClipboard(rawText);
  const gridRows = grid.length;
  const gridCols = grid.reduce((max, row) => Math.max(max, row.length), 0);
  const isSingleCell = gridRows === 1 && gridCols === 1;

  if (gridRows === 0 || gridCols === 0) {
    return {
      isSingleCell: false,
      gridRows: 0,
      gridCols: 0,
      updates: [],
      emptyCount: 0,
      issues: [],
      canApply: false,
    };
  }

  const priceRows = buildEditableMatrixPriceRows(model);
  const startRowIdx = priceRows.findIndex(
    (r) => r.service.serviceId === anchor.serviceId && r.paxType === anchor.paxType,
  );
  const startColIdx = model.columns.findIndex((c) => c.paxIndex === anchor.paxIndex);

  const updates: PlannedPasteCellUpdate[] = [];
  const issues: PasteValidationIssue[] = [];
  let emptyCount = 0;

  if (!canEdit) {
    issues.push({
      rowOffset: 0,
      colOffset: 0,
      rawValue: grid[0]?.[0] ?? "",
      kind: "permission_denied",
      targetLabel: "Bulk Price Editor",
      reason: "You do not have permission to edit bulk pricing drafts.",
    });
    return {
      isSingleCell,
      gridRows,
      gridCols,
      updates,
      emptyCount,
      issues,
      canApply: false,
    };
  }

  if (startRowIdx === -1 || startColIdx === -1) {
    issues.push({
      rowOffset: 0,
      colOffset: 0,
      rawValue: grid[0]?.[0] ?? "",
      kind: "unmappable",
      targetLabel: "Starting cell",
      reason: "Starting cell is not an editable pricing cell.",
    });
    return {
      isSingleCell,
      gridRows,
      gridCols,
      updates,
      emptyCount,
      issues,
      canApply: false,
    };
  }

  for (let r = 0; r < grid.length; r += 1) {
    const rowCells = grid[r] ?? [];
    for (let c = 0; c < rowCells.length; c += 1) {
      const rawCell = rowCells[c] ?? "";
      const parsed = parseClipboardPriceCell(rawCell);

      if (parsed.kind === "empty") {
        emptyCount += 1;
        continue;
      }

      const targetRow = priceRows[startRowIdx + r];
      const targetCol = model.columns[startColIdx + c];

      if (!targetRow) {
        issues.push({
          rowOffset: r,
          colOffset: c,
          rawValue: rawCell,
          kind: "unmappable",
          targetLabel: `Row +${r + 1}, Col +${c + 1}`,
          reason: "Pasted range extends below the last editable pricing row in the matrix.",
        });
        continue;
      }

      if (!targetCol) {
        issues.push({
          rowOffset: r,
          colOffset: c,
          rawValue: rawCell,
          kind: "unmappable",
          targetLabel: `${targetRow.service.title} (${targetRow.paxType.toUpperCase()})`,
          reason: "Pasted range extends past the last pricing level column in the matrix.",
        });
        continue;
      }

      if (!targetRow.configuredPaxIndexes.has(targetCol.paxIndex)) {
        issues.push({
          rowOffset: r,
          colOffset: c,
          rawValue: rawCell,
          kind: "unmappable",
          targetLabel: `${targetRow.service.title} · ${targetRow.paxType.toUpperCase()} · ${targetCol.paxIndex} Pax`,
          reason: `Level ${targetCol.paxIndex} Pax is not configured for this tour.`,
        });
        continue;
      }

      if (parsed.kind === "invalid") {
        issues.push({
          rowOffset: r,
          colOffset: c,
          rawValue: rawCell,
          kind: "invalid_value",
          targetLabel: `${targetRow.service.title} · ${targetRow.paxType.toUpperCase()} · ${targetCol.paxIndex} Pax`,
          reason: parsed.reason,
        });
        continue;
      }

      const level = targetRow.levelsByPax.get(targetCol.paxIndex) ?? null;
      const key = `${targetRow.service.pricingRuleId}:${targetCol.paxIndex}`;
      const existingEdit = currentEdits[key];
      const previousValueFormatted =
        targetRow.paxType === "adult"
          ? existingEdit?.adult ??
            (level ? (level.adultPriceMinor / 100).toFixed(2) : "")
          : existingEdit?.child ??
            (level ? (level.childPriceMinor / 100).toFixed(2) : "");

      updates.push({
        rowOffset: r,
        colOffset: c,
        serviceId: targetRow.service.serviceId,
        serviceTitle: targetRow.service.title,
        pricingRuleId: targetRow.service.pricingRuleId,
        currencyCode: targetRow.service.currencyCode,
        paxIndex: targetCol.paxIndex,
        paxType: targetRow.paxType,
        currentAdultMinor: level ? level.adultPriceMinor : null,
        currentChildMinor: level ? level.childPriceMinor : null,
        previousValueFormatted,
        newMinor: parsed.minor,
        newFormatted: parsed.formatted,
      });
    }
  }

  return {
    isSingleCell,
    gridRows,
    gridCols,
    updates,
    emptyCount,
    issues,
    canApply: canEdit && issues.length === 0 && updates.length > 0,
  };
}
