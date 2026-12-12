import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  convertUsdMinorToDisplay,
  getExchangeRateStatus,
  isExchangeRateUsable,
} from "@/lib/currency/convert";
import type { ExchangeRateSnapshot } from "@/types/currency";

function rate(
  partial: Partial<ExchangeRateSnapshot> &
    Pick<ExchangeRateSnapshot, "targetCurrency" | "rate" | "effectiveAt">,
): ExchangeRateSnapshot {
  return {
    baseCurrency: "USD",
    source: "manual",
    ...partial,
  };
}

describe("convertUsdMinorToDisplay", () => {
  const fresh = new Date().toISOString();

  it("returns USD identity without requiring an FX row", () => {
    const result = convertUsdMinorToDisplay({
      usdMinor: BigInt(2500),
      targetCurrency: "USD",
      targetDecimalPlaces: 2,
      rate: null,
    });
    assert.equal(result.ok, true);
    if (result.ok) {
      assert.equal(result.amountMinor, BigInt(2500));
      assert.equal(result.rate, "1");
    }
  });

  it("converts with a usable rate using half-up", () => {
    const result = convertUsdMinorToDisplay({
      usdMinor: BigInt(1000),
      targetCurrency: "AED",
      targetDecimalPlaces: 2,
      rate: rate({
        targetCurrency: "AED",
        rate: "3.6725",
        effectiveAt: fresh,
      }),
    });
    assert.equal(result.ok, true);
    if (result.ok) {
      assert.equal(result.amountMinor, BigInt(3673));
    }
  });

  it("refuses missing rates", () => {
    const result = convertUsdMinorToDisplay({
      usdMinor: BigInt(1000),
      targetCurrency: "AED",
      targetDecimalPlaces: 2,
      rate: null,
    });
    assert.deepEqual(result, { ok: false, reason: "missing_rate" });
  });

  it("refuses stale rates", () => {
    const stale = rate({
      targetCurrency: "EUR",
      rate: "0.92",
      effectiveAt: new Date(Date.now() - 40 * 24 * 60 * 60 * 1000).toISOString(),
    });
    assert.equal(getExchangeRateStatus(stale), "stale");
    assert.equal(isExchangeRateUsable(stale), false);
    const result = convertUsdMinorToDisplay({
      usdMinor: BigInt(1000),
      targetCurrency: "EUR",
      targetDecimalPlaces: 2,
      rate: stale,
    });
    assert.deepEqual(result, { ok: false, reason: "stale_rate" });
  });

  it("treats enabled currency without rate as missing, not invented", () => {
    assert.equal(getExchangeRateStatus(null), "missing");
    assert.equal(isExchangeRateUsable(null), false);
  });
});
