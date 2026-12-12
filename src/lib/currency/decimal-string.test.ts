import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  divRoundHalfUp,
  minorToDecimalString,
  multiplyMinorByRateHalfUp,
  parseDecimalString,
} from "@/lib/currency/decimal-string";

describe("decimal-string FX helpers", () => {
  it("parses positive decimal strings without float coercion", () => {
    const parsed = parseDecimalString("3.6725");
    assert.ok(parsed);
    assert.equal(parsed.digits, BigInt(36725));
    assert.equal(parsed.scale, 4);
    assert.equal(parsed.negative, false);
  });

  it("rejects scientific notation", () => {
    assert.equal(parseDecimalString("1e3"), null);
  });

  it("round half-up divides evenly and at .5", () => {
    assert.equal(divRoundHalfUp(BigInt(10), BigInt(4)), BigInt(3)); // 2.5 → 3
    assert.equal(divRoundHalfUp(BigInt(9), BigInt(4)), BigInt(2)); // 2.25 → 2
    assert.equal(divRoundHalfUp(BigInt(11), BigInt(4)), BigInt(3)); // 2.75 → 3
  });

  it("converts USD minor units by rate with half-up target scale", () => {
    // $10.00 * 3.6725 = 36.725 → AED 36.73
    const result = multiplyMinorByRateHalfUp({
      amountMinor: BigInt(1000),
      rate: "3.6725",
      sourceScale: 2,
      targetScale: 2,
    });
    assert.equal(result, BigInt(3673));
    assert.equal(minorToDecimalString(result!, 2), "36.73");
  });

  it("preserves identity rate", () => {
    const result = multiplyMinorByRateHalfUp({
      amountMinor: BigInt(1999),
      rate: "1",
      sourceScale: 2,
      targetScale: 2,
    });
    assert.equal(result, BigInt(1999));
  });
});
