import { minorToDecimalString } from "@/lib/currency/decimal-string";

export type FormatDisplayMoneyInput = {
  amountMinor: bigint | number;
  currencyCode: string;
  decimalPlaces: number;
  locale?: string;
  /** Optional currency display override (symbol still comes from Intl when possible). */
  currencyDisplay?: "symbol" | "narrowSymbol" | "code";
};

/**
 * Format a minor-unit amount with Intl.NumberFormat.
 * Amount is derived from integer minor units — not from a float major amount.
 */
export function formatDisplayMoney(input: FormatDisplayMoneyInput): string {
  const amountMinor =
    typeof input.amountMinor === "bigint"
      ? input.amountMinor
      : BigInt(Math.trunc(input.amountMinor));
  const scale = input.decimalPlaces;
  const decimal = minorToDecimalString(amountMinor, scale);
  // Intl needs a number for formatting display only after we've already rounded
  // via integer math. Build from decimal string parts to avoid binary float FX.
  const major = Number(decimal);
  const locale = input.locale?.trim() || "en-US";
  try {
    return new Intl.NumberFormat(locale, {
      style: "currency",
      currency: input.currencyCode,
      currencyDisplay: input.currencyDisplay ?? "symbol",
      minimumFractionDigits: scale,
      maximumFractionDigits: scale,
    }).format(major);
  } catch {
    return `${input.currencyCode} ${decimal}`;
  }
}
