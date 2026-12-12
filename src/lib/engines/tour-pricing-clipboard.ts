import {
  parseClipboardPriceCell,
  parseSpreadsheetClipboard,
} from "@/lib/engines/bulk-pricing/clipboard";

export type TourMatrixPaxType = "adult" | "child" | "infant";

export interface TourMatrixLevelRow {
  paxIndex: number;
  adultMajor: string;
  childMajor: string;
  infantMajor: string;
}

export interface TourMatrixCellCoord {
  paxType: TourMatrixPaxType;
  paxIndex: number;
}

export interface TourMatrixPlannedUpdate {
  rowOffset: number;
  colOffset: number;
  paxType: TourMatrixPaxType;
  paxIndex: number;
  previousValue: string;
  newFormatted: string;
}

export interface TourMatrixPasteIssue {
  rowOffset: number;
  colOffset: number;
  rawValue: string;
  kind: "invalid_value" | "unmappable" | "disabled_row";
  targetLabel: string;
  reason: string;
}

export interface TourMatrixPastePlan {
  isSingleCell: boolean;
  gridRows: number;
  gridCols: number;
  updates: TourMatrixPlannedUpdate[];
  emptyCount: number;
  issues: TourMatrixPasteIssue[];
  canApply: boolean;
}

export const TOUR_MATRIX_ROW_ORDER: readonly TourMatrixPaxType[] = [
  "adult",
  "child",
  "infant",
];

function rowFieldForType(
  row: TourMatrixLevelRow,
  paxType: TourMatrixPaxType,
): string {
  switch (paxType) {
    case "adult":
      return row.adultMajor;
    case "child":
      return row.childMajor;
    case "infant":
      return row.infantMajor;
  }
}

/**
 * Plans and validates an Excel/Sheets paste into the Tour Editor Base Passenger
 * Pricing matrix without mutating state. Reuses the Bulk Price Editor's strict
 * clipboard parser and numeric validation.
 */
export function planTourMatrixPaste(params: {
  rawText: string;
  rows: readonly TourMatrixLevelRow[];
  anchor: TourMatrixCellCoord;
  allowChildren: boolean;
  allowInfants: boolean;
}): TourMatrixPastePlan {
  const { rawText, rows, anchor, allowChildren, allowInfants } = params;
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

  const startRowIdx = TOUR_MATRIX_ROW_ORDER.indexOf(anchor.paxType);
  const startColIdx = rows.findIndex((r) => r.paxIndex === anchor.paxIndex);

  const updates: TourMatrixPlannedUpdate[] = [];
  const issues: TourMatrixPasteIssue[] = [];
  let emptyCount = 0;

  if (startRowIdx === -1 || startColIdx === -1) {
    issues.push({
      rowOffset: 0,
      colOffset: 0,
      rawValue: grid[0]?.[0] ?? "",
      kind: "unmappable",
      targetLabel: "Starting cell",
      reason: "Starting cell is outside the configured pricing levels.",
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

      const targetPaxType = TOUR_MATRIX_ROW_ORDER[startRowIdx + r];
      const targetLevel = rows[startColIdx + c];

      if (!targetPaxType) {
        issues.push({
          rowOffset: r,
          colOffset: c,
          rawValue: rawCell,
          kind: "unmappable",
          targetLabel: `Row +${r + 1}, Col +${c + 1}`,
          reason: "Pasted range extends below the last passenger pricing row.",
        });
        continue;
      }

      if (!targetLevel) {
        issues.push({
          rowOffset: r,
          colOffset: c,
          rawValue: rawCell,
          kind: "unmappable",
          targetLabel: `${targetPaxType.toUpperCase()} · Col +${c + 1}`,
          reason: `Pasted range extends past the last configured passenger level (${rows.length} Pax).`,
        });
        continue;
      }

      if (targetPaxType === "child" && !allowChildren) {
        issues.push({
          rowOffset: r,
          colOffset: c,
          rawValue: rawCell,
          kind: "disabled_row",
          targetLabel: `CHILD · ${targetLevel.paxIndex} Pax`,
          reason: "Child passengers are disabled for this tour.",
        });
        continue;
      }

      if (targetPaxType === "infant" && !allowInfants) {
        issues.push({
          rowOffset: r,
          colOffset: c,
          rawValue: rawCell,
          kind: "disabled_row",
          targetLabel: `INFANT · ${targetLevel.paxIndex} Pax`,
          reason: "Infant passengers are disabled for this tour.",
        });
        continue;
      }

      if (parsed.kind === "invalid") {
        issues.push({
          rowOffset: r,
          colOffset: c,
          rawValue: rawCell,
          kind: "invalid_value",
          targetLabel: `${targetPaxType.toUpperCase()} · ${targetLevel.paxIndex} Pax`,
          reason: parsed.reason,
        });
        continue;
      }

      updates.push({
        rowOffset: r,
        colOffset: c,
        paxType: targetPaxType,
        paxIndex: targetLevel.paxIndex,
        previousValue: rowFieldForType(targetLevel, targetPaxType),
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
    canApply: issues.length === 0 && updates.length > 0,
  };
}

/**
 * Applies validated paste updates immutably to Tour Editor `levelRows`.
 * Never touches cells outside `updates` or converts blank cells to zero.
 */
export function applyTourMatrixPasteUpdates(
  rows: readonly TourMatrixLevelRow[],
  updates: readonly TourMatrixPlannedUpdate[],
): TourMatrixLevelRow[] {
  if (updates.length === 0) return [...rows];

  const byPax = new Map<number, TourMatrixPlannedUpdate[]>();
  for (const u of updates) {
    const arr = byPax.get(u.paxIndex) ?? [];
    arr.push(u);
    byPax.set(u.paxIndex, arr);
  }

  return rows.map((row) => {
    const rowUpdates = byPax.get(row.paxIndex);
    if (!rowUpdates) return row;
    let next = row;
    for (const u of rowUpdates) {
      if (u.paxType === "adult") {
        next = { ...next, adultMajor: u.newFormatted };
      } else if (u.paxType === "child") {
        next = { ...next, childMajor: u.newFormatted };
      } else {
        next = { ...next, infantMajor: u.newFormatted };
      }
    }
    return next;
  });
}

/**
 * Formats a rectangular selection (or full Adult/Child range) as Excel-compatible
 * tab-separated columns and newline-separated rows.
 */
export function formatTourMatrixRangeForClipboard(params: {
  rows: readonly TourMatrixLevelRow[];
  start: TourMatrixCellCoord;
  end: TourMatrixCellCoord;
}): string {
  const { rows, start, end } = params;
  const r1 = TOUR_MATRIX_ROW_ORDER.indexOf(start.paxType);
  const r2 = TOUR_MATRIX_ROW_ORDER.indexOf(end.paxType);
  const c1 = rows.findIndex((r) => r.paxIndex === start.paxIndex);
  const c2 = rows.findIndex((r) => r.paxIndex === end.paxIndex);

  if (r1 === -1 || r2 === -1 || c1 === -1 || c2 === -1) return "";

  const minR = Math.min(r1, r2);
  const maxR = Math.max(r1, r2);
  const minC = Math.min(c1, c2);
  const maxC = Math.max(c1, c2);

  const lines: string[] = [];
  for (let r = minR; r <= maxR; r += 1) {
    const paxType = TOUR_MATRIX_ROW_ORDER[r];
    const cells: string[] = [];
    for (let c = minC; c <= maxC; c += 1) {
      const level = rows[c];
      cells.push(level ? rowFieldForType(level, paxType).trim() : "");
    }
    lines.push(cells.join("\t"));
  }
  return lines.join("\n");
}
