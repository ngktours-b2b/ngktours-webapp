import "server-only";

import { createClient } from "@supabase/supabase-js";
import { unstable_cache } from "next/cache";
import { CMS_LOCALES_CACHE_TAG } from "@/lib/cms/public-cache-tags";
import { getOptionalSupabasePublicEnv } from "@/lib/env";
import { isExchangeRateUsable } from "@/lib/currency/convert";
import type { Database, Json } from "@/types/database.types";
import type { PublicLanguage } from "@/types/locales";
import type { ExchangeRateSnapshot, PublicCurrency } from "@/types/currency";
import { DEFAULT_FALLBACK_LANGUAGE_CODE } from "@/types/locales";
import { CANONICAL_BASE_CURRENCY_CODE as USD } from "@/types/currency";

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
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

export const FALLBACK_LANGUAGES: PublicLanguage[] = [
  {
    code: "en",
    name: "English",
    nativeName: "English",
    direction: "ltr",
    isDefault: true,
    sortOrder: 10,
  },
  {
    code: "es",
    name: "Spanish",
    nativeName: "Español",
    direction: "ltr",
    isDefault: false,
    sortOrder: 20,
  },
  {
    code: "ar",
    name: "Arabic",
    nativeName: "العربية",
    direction: "rtl",
    isDefault: false,
    sortOrder: 30,
  },
];

const FALLBACK_CURRENCIES: PublicCurrency[] = [
  {
    code: "USD",
    name: "US Dollar",
    symbol: "$",
    decimalPlaces: 2,
    isDefault: true,
    isBase: true,
    sortOrder: 10,
  },
];

export type StorefrontLocaleCatalog = {
  languages: PublicLanguage[];
  currencies: PublicCurrency[];
  /** Currencies selectable in the header (enabled + usable FX, USD always). */
  selectableCurrencies: PublicCurrency[];
  ratesByCode: Record<string, ExchangeRateSnapshot>;
  defaultLanguageCode: string;
  defaultCurrencyCode: string;
  migrationPending: boolean;
};

type RawPublicLocaleCatalog = Omit<StorefrontLocaleCatalog, "selectableCurrencies">;

function buildFallbackRawCatalog(): RawPublicLocaleCatalog {
  return {
    languages: FALLBACK_LANGUAGES,
    currencies: FALLBACK_CURRENCIES,
    ratesByCode: {
      USD: {
        baseCurrency: USD,
        targetCurrency: USD,
        rate: "1",
        source: "system",
        effectiveAt: new Date(0).toISOString(),
      },
    },
    defaultLanguageCode: DEFAULT_FALLBACK_LANGUAGE_CODE,
    defaultCurrencyCode: USD,
    migrationPending: true,
  };
}

async function fetchPublicLocaleCatalogUncached(): Promise<RawPublicLocaleCatalog> {
  const publicEnv = getOptionalSupabasePublicEnv();
  if (!publicEnv) {
    return buildFallbackRawCatalog();
  }

  const supabase = createClient<Database>(
    publicEnv.supabaseUrl,
    publicEnv.supabaseAnonKey,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );

  const [langRes, curRes, rateRes] = await Promise.all([
    supabase.rpc("public_list_enabled_languages"),
    supabase.rpc("public_list_enabled_currencies"),
    supabase.rpc("public_get_current_exchange_rates"),
  ]);

  if (langRes.error || curRes.error || rateRes.error) {
    return buildFallbackRawCatalog();
  }

  const languages: PublicLanguage[] = [];
  for (const item of Array.isArray(langRes.data) ? langRes.data : []) {
    const row = asRecord(item as Json);
    if (!row) continue;
    const code = asString(row.code);
    const name = asString(row.name);
    const nativeName = asString(row.native_name);
    const direction = asString(row.direction);
    const isDefault = asBoolean(row.is_default);
    const sortOrder = asNumber(row.sort_order);
    if (
      !code ||
      !name ||
      !nativeName ||
      (direction !== "ltr" && direction !== "rtl") ||
      isDefault === null ||
      sortOrder === null
    ) {
      continue;
    }
    languages.push({
      code,
      name,
      nativeName,
      direction,
      isDefault,
      sortOrder,
    });
  }

  const currencies: PublicCurrency[] = [];
  for (const item of Array.isArray(curRes.data) ? curRes.data : []) {
    const row = asRecord(item as Json);
    if (!row) continue;
    const code = asString(row.code);
    const name = asString(row.name);
    const symbol = asString(row.symbol);
    const decimalPlaces = asNumber(row.decimal_places);
    const isDefault = asBoolean(row.is_default);
    const isBase = asBoolean(row.is_base);
    const sortOrder = asNumber(row.sort_order);
    if (
      !code ||
      !name ||
      !symbol ||
      decimalPlaces === null ||
      isDefault === null ||
      isBase === null ||
      sortOrder === null
    ) {
      continue;
    }
    currencies.push({
      code,
      name,
      symbol,
      decimalPlaces,
      isDefault,
      isBase,
      sortOrder,
    });
  }

  const ratesByCode: Record<string, ExchangeRateSnapshot> = {
    USD: {
      baseCurrency: USD,
      targetCurrency: USD,
      rate: "1",
      source: "system",
      effectiveAt: new Date(0).toISOString(),
    },
  };
  for (const item of Array.isArray(rateRes.data) ? rateRes.data : []) {
    const row = asRecord(item as Json);
    if (!row) continue;
    const target = asString(row.target_currency);
    const rate = asString(row.rate);
    const source = asString(row.source);
    const effectiveAt = asString(row.effective_at);
    if (!target || !rate || !source || !effectiveAt) continue;
    ratesByCode[target] = {
      baseCurrency: USD,
      targetCurrency: target,
      rate,
      source,
      effectiveAt,
    };
  }

  const defaultLanguageCode =
    languages.find((l) => l.isDefault)?.code ??
    languages[0]?.code ??
    DEFAULT_FALLBACK_LANGUAGE_CODE;
  const defaultCurrencyCode =
    currencies.find((c) => c.isDefault)?.code ??
    currencies[0]?.code ??
    USD;

  return {
    languages: languages.length > 0 ? languages : FALLBACK_LANGUAGES,
    currencies: currencies.length > 0 ? currencies : FALLBACK_CURRENCIES,
    ratesByCode,
    defaultLanguageCode,
    defaultCurrencyCode,
    migrationPending: false,
  };
}

/**
 * Cookie-independent public locale/currency catalog cached briefly across
 * requests and invalidated immediately via `CMS_LOCALES_CACHE_TAG`.
 * Exchange-rate staleness (`Date.now()`) is intentionally evaluated OUTSIDE
 * the cache at request time so validity rules remain exact and Cache Components
 * prerender checks are satisfied.
 */
const getCrossRequestRawLocaleCatalog = unstable_cache(
  fetchPublicLocaleCatalogUncached,
  ["cms-storefront-locale-catalog-v1"],
  {
    revalidate: 60,
    tags: [CMS_LOCALES_CACHE_TAG],
  },
);

export async function loadStorefrontLocaleCatalog(): Promise<StorefrontLocaleCatalog> {
  if (!getOptionalSupabasePublicEnv()) {
    const raw = buildFallbackRawCatalog();
    return {
      ...raw,
      selectableCurrencies: FALLBACK_CURRENCIES,
    };
  }

  try {
    const raw = await getCrossRequestRawLocaleCatalog();
    const nowMs = Date.now();
    const selectableCurrencies = raw.currencies.filter((currency) => {
      if (currency.code === USD) return true;
      return isExchangeRateUsable(raw.ratesByCode[currency.code] ?? null, {
        nowMs,
      });
    });

    return {
      ...raw,
      selectableCurrencies:
        selectableCurrencies.length > 0
          ? selectableCurrencies
          : FALLBACK_CURRENCIES,
    };
  } catch {
    const raw = buildFallbackRawCatalog();
    return {
      ...raw,
      selectableCurrencies: FALLBACK_CURRENCIES,
    };
  }
}
