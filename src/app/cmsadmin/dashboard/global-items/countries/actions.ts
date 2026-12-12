"use server";

import { getVerifiedCmsContext } from "@/lib/auth/staff-auth";
import {
  loadCmsGlobalCountriesAdmin,
  revalidateGlobalCountriesCache,
} from "@/lib/global-items/countries/load-countries";
import {
  parseCountryAlpha2,
  parseCountryName,
  parseCountrySortOrder,
  parseOptionalCountryAlpha3,
  parseOptionalCountryId,
  parseOptionalFlagAsset,
  parseReorderCountryIds,
} from "@/lib/global-items/countries/validation";
import { canManageGlobalItems } from "@/lib/global-items/permissions";
import { enforceRateLimit } from "@/lib/security/rate-limit-enforce";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { mapSafeAdminError } from "@/lib/validation/cms";
import type { CmsGlobalCountry } from "@/types/global-items";

export type CountriesActionState = {
  ok: boolean;
  message: string | null;
  error: string | null;
  countries?: CmsGlobalCountry[];
  migrationPending?: boolean;
};

type GateResult =
  | {
      ok: true;
      userId: string;
      supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>;
    }
  | { ok: false; state: CountriesActionState };

async function gateCountriesMutation(): Promise<GateResult> {
  const supabase = await createSupabaseServerClient();
  const staff = await getVerifiedCmsContext(supabase);
  if (!canManageGlobalItems(staff)) {
    return {
      ok: false,
      state: {
        ok: false,
        message: null,
        error: "You do not have permission to manage Global Items.",
      },
    };
  }

  const rate = await enforceRateLimit({
    key: `cms:global-items:countries:${staff!.userId}`,
    limit: 40,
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

function mapCountryRpcError(
  error: { code?: string; message?: string } | null,
  fallback: string,
): string {
  if (error?.code === "23505") {
    const msg = (error.message ?? "").toLowerCase();
    if (msg.includes("alpha3")) {
      return "A country with that ISO alpha-3 code already exists.";
    }
    return "A country with that ISO alpha-2 code already exists.";
  }
  return mapSafeAdminError(error, fallback);
}

async function reloadCountriesState(
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>,
  message: string,
): Promise<CountriesActionState> {
  revalidateGlobalCountriesCache();
  const loaded = await loadCmsGlobalCountriesAdmin(supabase);
  return {
    ok: true,
    message,
    error: null,
    countries: loaded.countries,
    migrationPending: loaded.migrationPending,
  };
}

export async function upsertGlobalCountryAction(input: {
  id?: string | null;
  codeAlpha2: string;
  codeAlpha3?: string | null;
  name: string;
  flagAsset?: string | null;
  isEnabled: boolean;
  sortOrder: number | string;
}): Promise<CountriesActionState> {
  const gate = await gateCountriesMutation();
  if (!gate.ok) return gate.state;

  const idRes = parseOptionalCountryId(input.id);
  if (!idRes.ok) return { ok: false, message: null, error: idRes.error };

  const alpha2Res = parseCountryAlpha2(input.codeAlpha2);
  if (!alpha2Res.ok) return { ok: false, message: null, error: alpha2Res.error };

  const alpha3Res = parseOptionalCountryAlpha3(input.codeAlpha3);
  if (!alpha3Res.ok) return { ok: false, message: null, error: alpha3Res.error };

  const nameRes = parseCountryName(input.name);
  if (!nameRes.ok) return { ok: false, message: null, error: nameRes.error };

  const flagRes = parseOptionalFlagAsset(input.flagAsset, alpha2Res.value);
  if (!flagRes.ok) return { ok: false, message: null, error: flagRes.error };

  const sortRes = parseCountrySortOrder(input.sortOrder);
  if (!sortRes.ok) return { ok: false, message: null, error: sortRes.error };

  const { error } = await gate.supabase.rpc("admin_upsert_cms_global_country", {
    p_id: idRes.value,
    p_code_alpha2: alpha2Res.value,
    p_code_alpha3: alpha3Res.value,
    p_name: nameRes.value,
    p_flag_asset: flagRes.value,
    p_is_enabled: Boolean(input.isEnabled),
    p_sort_order: sortRes.value,
  });

  if (error) {
    return {
      ok: false,
      message: null,
      error: mapCountryRpcError(error, "Unable to save country."),
    };
  }

  return reloadCountriesState(
    gate.supabase,
    idRes.value ? "Country updated." : "Country created.",
  );
}

export async function toggleGlobalCountryEnabledAction(input: {
  id: string;
  isEnabled: boolean;
}): Promise<CountriesActionState> {
  const gate = await gateCountriesMutation();
  if (!gate.ok) return gate.state;

  const idRes = parseOptionalCountryId(input.id);
  if (!idRes.ok || !idRes.value) {
    return { ok: false, message: null, error: "Invalid country identifier." };
  }

  const { error } = await gate.supabase.rpc(
    "admin_set_cms_global_country_enabled",
    {
      p_id: idRes.value,
      p_is_enabled: Boolean(input.isEnabled),
    },
  );

  if (error) {
    return {
      ok: false,
      message: null,
      error: mapCountryRpcError(error, "Unable to update country status."),
    };
  }

  return reloadCountriesState(
    gate.supabase,
    input.isEnabled ? "Country enabled." : "Country disabled.",
  );
}

export async function reorderGlobalCountriesAction(
  orderedIds: string[],
): Promise<CountriesActionState> {
  const gate = await gateCountriesMutation();
  if (!gate.ok) return gate.state;

  const idsRes = parseReorderCountryIds(orderedIds);
  if (!idsRes.ok) return { ok: false, message: null, error: idsRes.error };

  const { error } = await gate.supabase.rpc("admin_reorder_cms_global_countries", {
    p_ordered_ids: idsRes.value,
  });

  if (error) {
    return {
      ok: false,
      message: null,
      error: mapCountryRpcError(error, "Unable to reorder countries."),
    };
  }

  return reloadCountriesState(gate.supabase, "Country order updated.");
}
