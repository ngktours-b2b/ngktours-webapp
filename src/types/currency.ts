export type CmsCurrency = {
  id: string;
  code: string;
  name: string;
  symbol: string;
  decimalPlaces: number;
  isEnabled: boolean;
  isDefault: boolean;
  isBase: boolean;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
  latestRate: ExchangeRateSnapshot | null;
};

export type PublicCurrency = {
  code: string;
  name: string;
  symbol: string;
  decimalPlaces: number;
  isDefault: boolean;
  isBase: boolean;
  sortOrder: number;
};

export type ExchangeRateSnapshot = {
  baseCurrency: string;
  targetCurrency: string;
  /** Decimal string from Postgres numeric — never coerce with Number(). */
  rate: string;
  source: string;
  effectiveAt: string;
  updatedAt?: string;
};

export type ExchangeRateStatus = "configured" | "missing" | "stale";

export const CURRENCY_COOKIE_NAME = "ngk_currency";
export const CANONICAL_BASE_CURRENCY_CODE = "USD";
export const CANONICAL_USD_DECIMAL_PLACES = 2;

/** Foundation stale threshold for display FX (7 days). */
export const EXCHANGE_RATE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
