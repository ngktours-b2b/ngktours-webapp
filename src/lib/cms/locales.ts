import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { getExchangeRateStatus } from "@/lib/currency/convert";
import type { Database, Json } from "@/types/database.types";
import type {
  CmsCurrency,
  ExchangeRateSnapshot,
  ExchangeRateStatus,
} from "@/types/currency";
import type { CmsLanguage, TextDirection } from "@/types/locales";

type DbClient = SupabaseClient<Database>;

function asRecord(value: Json | null | unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return null;
  }
  return value as Record<string, unknown>;
}

function asString(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function asBoolean(value: unknown): boolean | null {
  return typeof value === "boolean" ? value : null;
}

function asNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function parseLanguage(row: Record<string, unknown>): CmsLanguage | null {
  const id = asString(row.id);
  const code = asString(row.code);
  const name = asString(row.name);
  const nativeName = asString(row.native_name);
  const direction = asString(row.direction);
  const isEnabled = asBoolean(row.is_enabled);
  const isDefault = asBoolean(row.is_default);
  const sortOrder = asNumber(row.sort_order);
  const createdAt = asString(row.created_at);
  const updatedAt = asString(row.updated_at);
  if (
    !id ||
    !code ||
    !name ||
    !nativeName ||
    (direction !== "ltr" && direction !== "rtl") ||
    isEnabled === null ||
    isDefault === null ||
    sortOrder === null ||
    !createdAt ||
    !updatedAt
  ) {
    return null;
  }
  return {
    id,
    code,
    name,
    nativeName,
    direction: direction as TextDirection,
    isEnabled,
    isDefault,
    sortOrder,
    createdAt,
    updatedAt,
  };
}

function parseLatestRate(
  raw: unknown,
  targetCurrency: string,
): ExchangeRateSnapshot | null {
  const row = asRecord(raw);
  if (!row) return null;
  const rate = asString(row.rate);
  const source = asString(row.source);
  const effectiveAt = asString(row.effective_at);
  const updatedAt = asString(row.updated_at) ?? undefined;
  if (!rate || !source || !effectiveAt) return null;
  return {
    baseCurrency: "USD",
    targetCurrency,
    rate,
    source,
    effectiveAt,
    updatedAt,
  };
}

function parseCurrency(row: Record<string, unknown>): CmsCurrency | null {
  const id = asString(row.id);
  const code = asString(row.code);
  const name = asString(row.name);
  const symbol = asString(row.symbol);
  const decimalPlaces = asNumber(row.decimal_places);
  const isEnabled = asBoolean(row.is_enabled);
  const isDefault = asBoolean(row.is_default);
  const isBase = asBoolean(row.is_base);
  const sortOrder = asNumber(row.sort_order);
  const createdAt = asString(row.created_at);
  const updatedAt = asString(row.updated_at);
  if (
    !id ||
    !code ||
    !name ||
    !symbol ||
    decimalPlaces === null ||
    isEnabled === null ||
    isDefault === null ||
    isBase === null ||
    sortOrder === null ||
    !createdAt ||
    !updatedAt
  ) {
    return null;
  }
  return {
    id,
    code,
    name,
    symbol,
    decimalPlaces,
    isEnabled,
    isDefault,
    isBase,
    sortOrder,
    createdAt,
    updatedAt,
    latestRate: parseLatestRate(row.latest_rate, code),
  };
}

export type LocalesLoadResult = {
  languages: CmsLanguage[];
  currencies: CmsCurrency[];
  migrationPending: boolean;
};

export function currencyRateStatus(currency: CmsCurrency): ExchangeRateStatus {
  if (currency.code === "USD") {
    return "configured";
  }
  return getExchangeRateStatus(currency.latestRate);
}

export async function loadCmsLocalesAdmin(
  supabase: DbClient,
): Promise<LocalesLoadResult> {
  const [languagesResult, currenciesResult] = await Promise.all([
    supabase.rpc("admin_list_cms_languages"),
    supabase.rpc("admin_list_cms_currencies"),
  ]);

  if (languagesResult.error || currenciesResult.error) {
    return { languages: [], currencies: [], migrationPending: true };
  }

  const languageRows = Array.isArray(languagesResult.data)
    ? languagesResult.data
    : [];
  const currencyRows = Array.isArray(currenciesResult.data)
    ? currenciesResult.data
    : [];

  const languages: CmsLanguage[] = [];
  for (const item of languageRows) {
    const row = asRecord(item);
    if (!row) continue;
    const parsed = parseLanguage(row);
    if (parsed) languages.push(parsed);
  }

  const currencies: CmsCurrency[] = [];
  for (const item of currencyRows) {
    const row = asRecord(item);
    if (!row) continue;
    const parsed = parseCurrency(row);
    if (parsed) currencies.push(parsed);
  }

  return {
    languages,
    currencies,
    migrationPending: false,
  };
}
