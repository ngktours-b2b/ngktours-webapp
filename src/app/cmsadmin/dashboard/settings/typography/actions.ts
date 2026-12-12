"use server";

import { revalidatePath, revalidateTag } from "next/cache";
import { getVerifiedCmsContext } from "@/lib/auth/staff-auth";
import { CMS_TYPOGRAPHY_CACHE_TAG } from "@/lib/cms/public-cache-tags";
import { loadFreshTypographySettings } from "@/lib/cms/typography";
import { canManageTypographySettings } from "@/lib/cms/typography-permissions";
import { validateTypographySettingsInput } from "@/lib/cms/typography-validation";
import { enforceRateLimit } from "@/lib/security/rate-limit-enforce";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { mapSafeAdminError } from "@/lib/validation/cms";
import type { Json } from "@/types/database.types";
import type {
  TypographySettings,
  TypographySettingsInput,
} from "@/types/typography";

export type TypographyActionState = {
  ok: boolean;
  message: string | null;
  error: string | null;
  settings?: TypographySettings;
  migrationPending?: boolean;
};

const SETTINGS_PATH = "/cmsadmin/dashboard/settings/typography";

function fail(error: string): TypographyActionState {
  return { ok: false, message: null, error };
}

function isMissingRpcError(error: {
  code?: string;
  message?: string;
} | null): boolean {
  if (!error) return false;
  const code = error.code ?? "";
  const message = error.message ?? "";
  return (
    code === "PGRST202" ||
    code === "PGRST205" ||
    code === "42883" ||
    code === "42P01" ||
    /could not find the function|does not exist/i.test(message)
  );
}

async function gateMutation(): Promise<
  | {
      ok: true;
      userId: string;
      supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>;
    }
  | { ok: false; state: TypographyActionState }
> {
  const supabase = await createSupabaseServerClient();
  const staff = await getVerifiedCmsContext(supabase);
  if (!canManageTypographySettings(staff)) {
    return {
      ok: false,
      state: fail("You do not have permission to manage typography settings."),
    };
  }

  const rate = await enforceRateLimit({
    key: `cms:typography:${staff!.userId}`,
    limit: 30,
    windowMs: 60_000,
    fallback: "memory",
  });
  if (!rate.allowed) {
    return {
      ok: false,
      state: fail("Too many requests. Please wait a moment and try again."),
    };
  }

  return { ok: true, userId: staff!.userId, supabase };
}

async function reloadAndRevalidate(
  message: string,
): Promise<TypographyActionState> {
  revalidateTag(CMS_TYPOGRAPHY_CACHE_TAG, { expire: 0 });
  revalidatePath(SETTINGS_PATH);
  revalidatePath("/", "layout");
  revalidatePath("/cmsadmin/dashboard", "layout");

  const fresh = await loadFreshTypographySettings();
  return {
    ok: true,
    message,
    error: null,
    settings: fresh.settings,
    migrationPending: fresh.migrationPending,
  };
}

export async function saveTypographySettingsAction(
  input: TypographySettingsInput,
): Promise<TypographyActionState> {
  const gate = await gateMutation();
  if (!gate.ok) return gate.state;

  const validated = validateTypographySettingsInput(input);
  if (!validated.ok) {
    return fail(validated.error);
  }

  const { error } = await gate.supabase.rpc(
    "admin_update_cms_typography_settings",
    {
      p_storefront_config: validated.value.storefront as unknown as Json,
      p_cms_config: validated.value.cms as unknown as Json,
    },
  );

  if (error) {
    if (isMissingRpcError(error)) {
      return fail(
        "Typography settings are not available yet. Apply the latest database-ngk-patch.sql in Supabase.",
      );
    }
    return fail(
      mapSafeAdminError(error, "Unable to save typography settings."),
    );
  }

  return reloadAndRevalidate("Typography settings saved.");
}

export async function resetTypographySettingsAction(): Promise<TypographyActionState> {
  const gate = await gateMutation();
  if (!gate.ok) return gate.state;

  const { error } = await gate.supabase.rpc(
    "admin_reset_cms_typography_settings",
  );

  if (error) {
    if (isMissingRpcError(error)) {
      return fail(
        "Typography settings are not available yet. Apply the latest database-ngk-patch.sql in Supabase.",
      );
    }
    return fail(
      mapSafeAdminError(error, "Unable to reset typography settings."),
    );
  }

  return reloadAndRevalidate("Typography settings restored to defaults.");
}
