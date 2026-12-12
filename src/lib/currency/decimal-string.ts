/**
 * Precise decimal-string helpers for FX math.
 * Never use Number/parseFloat for financial conversion.
 */

export type ParsedDecimal = {
  /** Absolute scaled integer digits (no decimal point). */
  digits: bigint;
  /** Number of digits after the decimal point in the original string. */
  scale: number;
  negative: boolean;
};

const DECIMAL_REGEX = /^-?[0-9]+(\.[0-9]+)?$/;
const ZERO = BigInt(0);
const ONE = BigInt(1);
const TWO = BigInt(2);
const TEN = BigInt(10);

export function parseDecimalString(raw: string): ParsedDecimal | null {
  const value = raw.trim();
  if (!DECIMAL_REGEX.test(value)) {
    return null;
  }
  const negative = value.startsWith("-");
  const unsigned = negative ? value.slice(1) : value;
  const [wholeRaw, fractionRaw = ""] = unsigned.split(".");
  const whole = wholeRaw.replace(/^0+(?=\d)/, "") || "0";
  const scale = fractionRaw.length;
  const digits = BigInt(scale > 0 ? `${whole}${fractionRaw}` : whole);
  return {
    digits: digits < ZERO ? -digits : digits,
    scale,
    negative,
  };
}

function pow10(exp: number): bigint {
  let result = ONE;
  for (let i = 0; i < exp; i += 1) {
    result *= TEN;
  }
  return result;
}

/** Round half-up division of non-negative n / d → quotient. */
export function divRoundHalfUp(n: bigint, d: bigint): bigint {
  if (d <= ZERO) {
    throw new Error("Division by zero or negative divisor.");
  }
  if (n < ZERO) {
    throw new Error("divRoundHalfUp expects a non-negative numerator.");
  }
  return (n + d / TWO) / d;
}

/**
 * Multiply an integer minor-unit amount by a positive decimal rate string,
 * then scale to `targetScale` fractional digits with round half-up.
 */
export function multiplyMinorByRateHalfUp(options: {
  amountMinor: bigint;
  rate: string;
  sourceScale: number;
  targetScale: number;
}): bigint | null {
  const { amountMinor, rate, sourceScale, targetScale } = options;
  if (amountMinor < ZERO) {
    return null;
  }
  if (
    sourceScale < 0 ||
    targetScale < 0 ||
    sourceScale > 18 ||
    targetScale > 18
  ) {
    return null;
  }
  const parsed = parseDecimalString(rate);
  if (!parsed || parsed.negative || parsed.digits === ZERO) {
    return null;
  }

  const numerator = amountMinor * parsed.digits * pow10(targetScale);
  const denominator = pow10(sourceScale) * pow10(parsed.scale);
  return divRoundHalfUp(numerator, denominator);
}

export function minorToDecimalString(amountMinor: bigint, scale: number): string {
  if (scale < 0) {
    throw new Error("scale must be >= 0");
  }
  const negative = amountMinor < ZERO;
  const abs = negative ? -amountMinor : amountMinor;
  const factor = pow10(scale);
  const whole = abs / factor;
  const fraction = abs % factor;
  const sign = negative ? "-" : "";
  if (scale === 0) {
    return `${sign}${whole.toString()}`;
  }
  return `${sign}${whole.toString()}.${fraction.toString().padStart(scale, "0")}`;
}
