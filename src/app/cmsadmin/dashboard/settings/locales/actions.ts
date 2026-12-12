"use server";

import { revalidatePath, revalidateTag } from "next/cache";
import { CMS_LOCALES_CACHE_TAG } from "@/lib/cms/public-cache-tags";
import { getVerifiedCmsContext } from "@/lib/auth/staff-auth";
import { canManageLocalesSettings } from "@/lib/cms/locales-permissions";
import { loadCmsLocalesAdmin } from "@/lib/cms/locales";
import { enforceRateLimit } from "@/lib/security/rate-limit-enforce";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { mapSafeAdminError } from "@/lib/validation/cms";
import {
  parseBoundedDisplayName,
  parseCurrencyCode,
  parseDecimalPlaces,
  parseExchangeRateString,
  parseLanguageCode,
  parseSortOrder,
  parseTextDirection,
} from "@/lib/validation/locales";
import type { CmsCurrency } from "@/types/currency";
import type { CmsLanguage } from "@/types/locales";

export type LocalesActionState = {
  ok: boolean;
  message: string | null;
  error: string | null;
  languages?: CmsLanguage[];
  currencies?: CmsCurrency[];
  migrationPending?: boolean;
};

const SETTINGS_PATH = "/cmsadmin/dashboard/settings/locales";

async function reloadState(
  message: string,
): Promise<LocalesActionState> {
  const supabase = await createSupabaseServerClient();
  const loaded = await loadCmsLocalesAdmin(supabase);
  revalidateTag(CMS_LOCALES_CACHE_TAG, { expire: 0 });
  revalidatePath(SETTINGS_PATH);
  revalidatePath("/", "layout");
  return {
    ok: true,
    message,
    error: null,
    languages: loaded.languages,
    currencies: loaded.currencies,
    migrationPending: loaded.migrationPending,
  };
}

async function gateLocalesMutation(): Promise<
  | { ok: true; userId: string; supabase: Awaited<ReturnType<typeof createSupabaseServerClient>> }
  | { ok: false; state: LocalesActionState }
> {
  const supabase = await createSupabaseServerClient();
  const staff = await getVerifiedCmsContext(supabase);
  if (!canManageLocalesSettings(staff)) {
    return {
      ok: false,
      state: {
        ok: false,
        message: null,
        error: "You do not have permission to manage languages and currencies.",
      },
    };
  }

  const rate = await enforceRateLimit({
    key: `cms:locales:${staff!.userId}`,
    limit: 30,
    windowMs: 60_000,
    fallback: "memory",
  });
  if (!rate.allowed) {
    return {
      ok: false,
      state: {
        ok: false,
        message: null,
        error: "Too many requests. Please wait a moment and try again.",
      },
    };
  }

  return { ok: true, userId: staff!.userId, supabase };
}

function readOptionalUuid(formData: FormData, key: string): string | null {
  const raw = formData.get(key);
  if (typeof raw !== "string" || !raw.trim()) return null;
  return raw.trim();
}

function readBooleanFlag(formData: FormData, key: string): boolean {
  const raw = formData.get(key);
  return raw === "true" || raw === "on" || raw === "1";
}

export async function upsertLanguageAction(
  _prev: LocalesActionState,
  formData: FormData,
): Promise<LocalesActionState> {
  const gate = await gateLocalesMutation();
  if (!gate.ok) return gate.state;

  const code = parseLanguageCode(formData.get("code"));
  const name = parseBoundedDisplayName(formData.get("name"), "Language name");
  const nativeName = parseBoundedDisplayName(
    formData.get("native_name"),
    "Native name",
  );
  const direction = parseTextDirection(formData.get("direction"));
  const sortOrder = parseSortOrder(formData.get("sort_order"));
  if (!code.ok) return { ok: false, message: null, error: code.error };
  if (!name.ok) return { ok: false, message: null, error: name.error };
  if (!nativeName.ok) return { ok: false, message: null, error: nativeName.error };
  if (!direction.ok) return { ok: false, message: null, error: direction.error };
  if (!sortOrder.ok) return { ok: false, message: null, error: sortOrder.error };

  const isEnabled = readBooleanFlag(formData, "is_enabled");
  const makeDefault = readBooleanFlag(formData, "make_default");
  const newDefaultRaw = formData.get("new_default_code");
  const newDefaultCode =
    typeof newDefaultRaw === "string" && newDefaultRaw.trim()
      ? parseLanguageCode(newDefaultRaw)
      : null;
  if (newDefaultCode && !newDefaultCode.ok) {
    return { ok: false, message: null, error: newDefaultCode.error };
  }

  const { error } = await gate.supabase.rpc("admin_upsert_cms_language", {
    p_id: readOptionalUuid(formData, "id"),
    p_code: code.data,
    p_name: name.data,
    p_native_name: nativeName.data,
    p_direction: direction.data,
    p_is_enabled: isEnabled,
    p_sort_order: sortOrder.data,
    p_make_default: makeDefault,
    p_new_default_code: newDefaultCode?.ok ? newDefaultCode.data : null,
  });

  if (error) {
    return {
      ok: false,
      message: null,
      error: mapSafeAdminError(error, "Unable to save language."),
    };
  }

  return reloadState("Language saved.");
}

export async function setDefaultLanguageAction(
  _prev: LocalesActionState,
  formData: FormData,
): Promise<LocalesActionState> {
  const gate = await gateLocalesMutation();
  if (!gate.ok) return gate.state;

  const code = parseLanguageCode(formData.get("code"));
  if (!code.ok) return { ok: false, message: null, error: code.error };

  const { error } = await gate.supabase.rpc("admin_set_default_language", {
    p_code: code.data,
  });
  if (error) {
    return {
      ok: false,
      message: null,
      error: mapSafeAdminError(error, "Unable to set default language."),
    };
  }
  return reloadState("Default language updated.");
}

export async function upsertCurrencyAction(
  _prev: LocalesActionState,
  formData: FormData,
): Promise<LocalesActionState> {
  const gate = await gateLocalesMutation();
  if (!gate.ok) return gate.state;

  const code = parseCurrencyCode(formData.get("code"));
  const name = parseBoundedDisplayName(formData.get("name"), "Currency name");
  const symbol = parseBoundedDisplayName(formData.get("symbol"), "Symbol", 8);
  const decimalPlaces = parseDecimalPlaces(formData.get("decimal_places"));
  const sortOrder = parseSortOrder(formData.get("sort_order"));
  if (!code.ok) return { ok: false, message: null, error: code.error };
  if (!name.ok) return { ok: false, message: null, error: name.error };
  if (!symbol.ok) return { ok: false, message: null, error: symbol.error };
  if (!decimalPlaces.ok) {
    return { ok: false, message: null, error: decimalPlaces.error };
  }
  if (!sortOrder.ok) return { ok: false, message: null, error: sortOrder.error };

  const isEnabled = readBooleanFlag(formData, "is_enabled");
  const makeDefault = readBooleanFlag(formData, "make_default");
  const newDefaultRaw = formData.get("new_default_code");
  const newDefaultCode =
    typeof newDefaultRaw === "string" && newDefaultRaw.trim()
      ? parseCurrencyCode(newDefaultRaw)
      : null;
  if (newDefaultCode && !newDefaultCode.ok) {
    return { ok: false, message: null, error: newDefaultCode.error };
  }

  const { error } = await gate.supabase.rpc("admin_upsert_cms_currency", {
    p_id: readOptionalUuid(formData, "id"),
    p_code: code.data,
    p_name: name.data,
    p_symbol: symbol.data,
    p_decimal_places: decimalPlaces.data,
    p_is_enabled: isEnabled,
    p_sort_order: sortOrder.data,
    p_make_default: makeDefault,
    p_new_default_code: newDefaultCode?.ok ? newDefaultCode.data : null,
  });

  if (error) {
    return {
      ok: false,
      message: null,
      error: mapSafeAdminError(error, "Unable to save currency."),
    };
  }

  return reloadState("Currency saved.");
}

export async function setDefaultCurrencyAction(
  _prev: LocalesActionState,
  formData: FormData,
): Promise<LocalesActionState> {
  const gate = await gateLocalesMutation();
  if (!gate.ok) return gate.state;

  const code = parseCurrencyCode(formData.get("code"));
  if (!code.ok) return { ok: false, message: null, error: code.error };

  const { error } = await gate.supabase.rpc("admin_set_default_currency", {
    p_code: code.data,
  });
  if (error) {
    return {
      ok: false,
      message: null,
      error: mapSafeAdminError(error, "Unable to set default currency."),
    };
  }
  return reloadState("Default currency updated.");
}

export async function setExchangeRateAction(
  _prev: LocalesActionState,
  formData: FormData,
): Promise<LocalesActionState> {
  const gate = await gateLocalesMutation();
  if (!gate.ok) return gate.state;

  const code = parseCurrencyCode(formData.get("target_currency"));
  const rate = parseExchangeRateString(formData.get("rate"));
  if (!code.ok) return { ok: false, message: null, error: code.error };
  if (!rate.ok) return { ok: false, message: null, error: rate.error };

  const { error } = await gate.supabase.rpc("admin_set_exchange_rate", {
    p_target_currency: code.data,
    p_rate: rate.data,
    p_source: "manual",
    p_effective_at: null,
  });
  if (error) {
    return {
      ok: false,
      message: null,
      error: mapSafeAdminError(error, "Unable to save exchange rate."),
    };
  }
  return reloadState("Exchange rate saved.");
}
