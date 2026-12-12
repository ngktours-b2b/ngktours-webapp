import {
  CANONICAL_BASE_CURRENCY_CODE,
  CANONICAL_USD_DECIMAL_PLACES,
  EXCHANGE_RATE_MAX_AGE_MS,
  type ExchangeRateSnapshot,
  type ExchangeRateStatus,
} from "@/types/currency";
import { multiplyMinorByRateHalfUp } from "@/lib/currency/decimal-string";

export type ConvertUsdResult =
  | {
      ok: true;
      /** Display amount in target currency minor units. */
      amountMinor: bigint;
      targetCurrency: string;
      rate: string;
      effectiveAt: string;
    }
  | {
      ok: false;
      reason: "missing_rate" | "invalid_rate" | "stale_rate" | "invalid_amount";
    };

export function getExchangeRateStatus(
  rate: ExchangeRateSnapshot | null | undefined,
  options: { nowMs?: number; maxAgeMs?: number } = {},
): ExchangeRateStatus {
  if (!rate?.rate?.trim()) {
    return "missing";
  }
  if (
    rate.targetCurrency === CANONICAL_BASE_CURRENCY_CODE &&
    rate.rate.trim() === "1"
  ) {
    return "configured";
  }
  const maxAgeMs = options.maxAgeMs ?? EXCHANGE_RATE_MAX_AGE_MS;
  const nowMs = options.nowMs ?? Date.now();
  const effectiveMs = Date.parse(rate.effectiveAt);
  if (!Number.isFinite(effectiveMs)) {
    return "stale";
  }
  if (nowMs - effectiveMs > maxAgeMs) {
    return "stale";
  }
  return "configured";
}

export function isExchangeRateUsable(
  rate: ExchangeRateSnapshot | null | undefined,
  options: { nowMs?: number; maxAgeMs?: number } = {},
): boolean {
  return getExchangeRateStatus(rate, options) === "configured";
}

/**
 * Convert canonical USD minor units to a display currency using a decimal-string rate.
 * Round half-up to the target currency's decimal places.
 */
export function convertUsdMinorToDisplay(options: {
  usdMinor: bigint | number;
  targetCurrency: string;
  targetDecimalPlaces: number;
  rate: ExchangeRateSnapshot | null | undefined;
  nowMs?: number;
  maxAgeMs?: number;
}): ConvertUsdResult {
  const usdMinor =
    typeof options.usdMinor === "bigint"
      ? options.usdMinor
      : BigInt(Math.trunc(options.usdMinor));

  if (usdMinor < BigInt(0)) {
    return { ok: false, reason: "invalid_amount" };
  }

  const target = options.targetCurrency.trim().toUpperCase();

  if (target === CANONICAL_BASE_CURRENCY_CODE) {
    return {
      ok: true,
      amountMinor: usdMinor,
      targetCurrency: CANONICAL_BASE_CURRENCY_CODE,
      rate: "1",
      effectiveAt: options.rate?.effectiveAt ?? new Date(0).toISOString(),
    };
  }

  if (!options.rate || options.rate.targetCurrency.toUpperCase() !== target) {
    return { ok: false, reason: "missing_rate" };
  }

  const status = getExchangeRateStatus(options.rate, options);
  if (status === "missing") {
    return { ok: false, reason: "missing_rate" };
  }
  if (status === "stale") {
    return { ok: false, reason: "stale_rate" };
  }

  const converted = multiplyMinorByRateHalfUp({
    amountMinor: usdMinor,
    rate: options.rate.rate,
    sourceScale: CANONICAL_USD_DECIMAL_PLACES,
    targetScale: options.targetDecimalPlaces,
  });

  if (converted === null) {
    return { ok: false, reason: "invalid_rate" };
  }

  return {
    ok: true,
    amountMinor: converted,
    targetCurrency: target,
    rate: options.rate.rate,
    effectiveAt: options.rate.effectiveAt,
  };
}
