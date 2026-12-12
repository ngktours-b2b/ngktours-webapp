import {
  parseClipboardPriceCell,
  parseSpreadsheetClipboard,
} from "@/lib/engines/bulk-pricing/clipboard";

export const CONVERTER_INPUT_COUNT = 33;
export const CONVERTER_OUTPUT_COUNT = 45;

export interface Converted45PricingResult {
  adultFormatted: string[];
  childFormatted: string[];
  adultMinor: number[];
  childMinor: number[];
}

export type ValidateAndConvert33To45Result =
  | { ok: true; data: Converted45PricingResult }
  | { ok: false; error: string };

/**
 * Exact 33 -> 45 passenger-level expansion:
 * - Levels 1–30  <- input[0..29] (direct copy)
 * - Levels 31–35 <- input[30] repeated 5 times
 * - Levels 36–41 <- input[31] repeated 6 times
 * - Levels 42–45 <- input[32] repeated 4 times
 */
export function extend33To45<T>(values: readonly T[]): T[] {
  if (values.length !== CONVERTER_INPUT_COUNT) {
    throw new Error("Exactly 33 values are required.");
  }

  return [
    ...values.slice(0, 30),
    ...Array<T>(5).fill(values[30]),
    ...Array<T>(6).fill(values[31]),
    ...Array<T>(4).fill(values[32]),
  ];
}

/**
 * Parses copied Excel/Sheets text into 1D or 2D raw cell strings for the
 * 33-value converter input grids. Supports horizontal (1×33), vertical (33×1),
 * or 2-row Adult+Child (2×33) pastes.
 */
export function parseConverterClipboard(rawText: string): {
  flat: string[];
  twoRowPair: { adult: string[]; child: string[] } | null;
} {
  const grid = parseSpreadsheetClipboard(rawText);
  if (grid.length === 0) {
    return { flat: [], twoRowPair: null };
  }

  // If operator copied 2 rows (Adult + Child) side-by-side horizontally
  if (
    grid.length === 2 &&
    (grid[0]?.length ?? 0) > 1 &&
    (grid[1]?.length ?? 0) > 1
  ) {
    return {
      flat: grid.flat(),
      twoRowPair: {
        adult: grid[0] ?? [],
        child: grid[1] ?? [],
      },
    };
  }

  // Horizontal (1×N), vertical (N×1), or rectangular flattened in reading order
  const flat: string[] = [];
  for (const row of grid) {
    for (const cell of row) {
      flat.push(cell);
    }
  }
  return { flat, twoRowPair: null };
}

function validate33Category(
  label: "Adult" | "Child",
  inputs: readonly string[],
):
  | { ok: true; formatted: string[]; minor: number[] }
  | { ok: false; error: string } {
  if (inputs.length !== CONVERTER_INPUT_COUNT) {
    return {
      ok: false,
      error: `${label} requires exactly ${CONVERTER_INPUT_COUNT} values (received ${inputs.length}).`,
    };
  }

  const formatted: string[] = [];
  const minor: number[] = [];

  for (let i = 0; i < CONVERTER_INPUT_COUNT; i += 1) {
    const raw = inputs[i] ?? "";
    const parsed = parseClipboardPriceCell(raw);
    if (parsed.kind === "empty") {
      return {
        ok: false,
        error: `${label} value #${i + 1} is empty. All 33 ${label} values are required.`,
      };
    }
    if (parsed.kind === "invalid") {
      return {
        ok: false,
        error: `${label} value #${i + 1} ("${raw.trim()}"): ${parsed.reason}`,
      };
    }
    formatted.push(parsed.formatted);
    minor.push(parsed.minor);
  }

  return { ok: true, formatted, minor };
}

/**
 * Validates all 33 Adult and 33 Child inputs using the shared pricing
 * validation rules and runs `extend33To45` independently on each category.
 * Fails atomically with no partial conversion if any value is missing/invalid.
 */
export function validateAndConvert33To45(
  adultInputs: readonly string[],
  childInputs: readonly string[],
): ValidateAndConvert33To45Result {
  const adultRes = validate33Category("Adult", adultInputs);
  if (!adultRes.ok) return adultRes;

  const childRes = validate33Category("Child", childInputs);
  if (!childRes.ok) return childRes;

  return {
    ok: true,
    data: {
      adultFormatted: extend33To45(adultRes.formatted),
      childFormatted: extend33To45(childRes.formatted),
      adultMinor: extend33To45(adultRes.minor),
      childMinor: extend33To45(childRes.minor),
    },
  };
}
