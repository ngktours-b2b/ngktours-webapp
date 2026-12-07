"use server";

import { revalidatePath } from "next/cache";
import { getVerifiedCmsContext } from "@/lib/auth/staff-auth";
import {
  getMediaStorageEnvStatus,
  loadMediaLibraryStats,
  loadMediaStorageSettings,
} from "@/lib/cms/media";
import {
  canManageMediaStorageSettings,
  canRecordMediaStorageConnectionTest,
} from "@/lib/media/permissions";
import { enforceMediaRateLimit } from "@/lib/media/rate-limit";
import {
  mediaStorageConnectionMessage,
  testR2Connection,
} from "@/lib/media/r2-service";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { mapSafeAdminError } from "@/lib/validation/cms";
import {
  DEFAULT_ALLOWED_MEDIA_MIME_TYPES,
  type MediaLibraryStats,
  type MediaStorageEnvStatus,
  type MediaStorageOperationalSettings,
} from "@/types/media";

export type StorageSettingsMutationState = {
  ok: boolean;
  message: string | null;
  error: string | null;
  settings?: MediaStorageOperationalSettings;
  envStatus?: MediaStorageEnvStatus;
  stats?: MediaLibraryStats;
};

const ALLOWED_MIME_SET = new Set<string>(DEFAULT_ALLOWED_MEDIA_MIME_TYPES);

function parseMimeList(raw: FormDataEntryValue | null): string[] | null {
  if (typeof raw !== "string") return null;
  const items = raw
    .split(/[\n,]+/)
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);
  if (items.length === 0) return null;
  if (items.some((item) => !ALLOWED_MIME_SET.has(item) && !item.startsWith("image/"))) {
    return null;
  }
  return [...new Set(items)];
}

export async function saveMediaStorageSettingsAction(
  _prev: StorageSettingsMutationState,
  formData: FormData,
): Promise<StorageSettingsMutationState> {
  const supabase = await createSupabaseServerClient();
  const staff = await getVerifiedCmsContext(supabase);

  if (!canManageMediaStorageSettings(staff)) {
    return {
      ok: false,
      message: null,
      error: "You do not have permission to manage media storage settings.",
    };
  }

  const rate = await enforceMediaRateLimit({
    operation: "storage-settings",
    userId: staff!.userId,
  });
  if (!rate.allowed) {
    return {
      ok: false,
      message: null,
      error: rate.errorMessage,
    };
  }

  const maxRaw = formData.get("max_upload_bytes");
  const maxUploadBytes =
    typeof maxRaw === "string" ? Number.parseInt(maxRaw, 10) : Number.NaN;
  if (!Number.isFinite(maxUploadBytes) || maxUploadBytes < 102400 || maxUploadBytes > 52428800) {
    return {
      ok: false,
      message: null,
      error: "Upload size limit must be between 100 KB and 50 MB.",
    };
  }

  const mimeTypes = parseMimeList(formData.get("allowed_mime_types"));
  if (!mimeTypes) {
    return {
      ok: false,
      message: null,
      error: "Provide at least one allowed image MIME type.",
    };
  }

  const { error } = await supabase.rpc("admin_update_cms_media_storage_settings", {
    p_max_upload_bytes: maxUploadBytes,
    p_allowed_mime_types: mimeTypes,
  });

  if (error) {
    return {
      ok: false,
      message: null,
      error: mapSafeAdminError(error, "Unable to save storage settings."),
    };
  }

  revalidatePath("/cmsadmin/dashboard/settings/media-storage");
  const { settings } = await loadMediaStorageSettings(supabase);

  return {
    ok: true,
    message: "Operational storage settings saved.",
    error: null,
    settings,
    envStatus: getMediaStorageEnvStatus(),
  };
}

export async function testMediaStorageConnectionAction(): Promise<StorageSettingsMutationState> {
  const supabase = await createSupabaseServerClient();
  const staff = await getVerifiedCmsContext(supabase);

  if (!canRecordMediaStorageConnectionTest(staff)) {
    return {
      ok: false,
      message: null,
      error: "You do not have permission to test media storage.",
    };
  }

  const rate = await enforceMediaRateLimit({
    operation: "storage-test",
    userId: staff!.userId,
  });
  if (!rate.allowed) {
    return {
      ok: false,
      message: null,
      error: rate.errorMessage,
    };
  }

  const result = await testR2Connection();
  const classification = result.classification;
  const safeMessage = mediaStorageConnectionMessage(classification);

  try {
    const admin = createSupabaseAdminClient();
    const { error: recordError } = await admin.rpc(
      "admin_record_cms_media_connection_test",
      {
        p_actor_id: staff!.userId,
        p_classification: classification,
      },
    );

    if (recordError) {
      return {
        ok: false,
        message: null,
        error: "Unable to record the storage connection test.",
      };
    }
  } catch {
    return {
      ok: false,
      message: null,
      error: "Unable to record the storage connection test.",
    };
  }

  const [{ settings }, { stats }] = await Promise.all([
    loadMediaStorageSettings(supabase),
    loadMediaLibraryStats(supabase),
  ]);

  revalidatePath("/cmsadmin/dashboard/settings/media-storage");

  if (!result.ok) {
    return {
      ok: false,
      message: null,
      error: safeMessage,
      settings,
      envStatus: getMediaStorageEnvStatus(),
      stats,
    };
  }

  return {
    ok: true,
    message: safeMessage,
    error: null,
    settings,
    envStatus: getMediaStorageEnvStatus(),
    stats,
  };
}

export async function validatePublicMediaUrlAction(): Promise<StorageSettingsMutationState> {
  const supabase = await createSupabaseServerClient();
  const staff = await getVerifiedCmsContext(supabase);

  if (!canManageMediaStorageSettings(staff)) {
    return {
      ok: false,
      message: null,
      error: "You do not have permission to validate the public media domain.",
    };
  }

  const envStatus = getMediaStorageEnvStatus();
  if (!envStatus.publicUrl) {
    return {
      ok: false,
      message: null,
      error: "R2_PUBLIC_URL is not configured.",
      envStatus,
    };
  }

  try {
    const response = await fetch(envStatus.publicUrl, {
      method: "HEAD",
      redirect: "follow",
      signal: AbortSignal.timeout(8000),
    });
    return {
      ok: true,
      message: `Public media domain responded with HTTP ${response.status}.`,
      error: null,
      envStatus,
    };
  } catch (error) {
    const detail =
      error instanceof Error ? error.message : "Public media domain is unreachable.";
    return {
      ok: false,
      message: null,
      error: detail,
      envStatus,
    };
  }
}

export async function refreshMediaStorageStatusAction(): Promise<StorageSettingsMutationState> {
  const supabase = await createSupabaseServerClient();
  const staff = await getVerifiedCmsContext(supabase);

  if (!canManageMediaStorageSettings(staff)) {
    return {
      ok: false,
      message: null,
      error: "You do not have permission to refresh storage status.",
    };
  }

  const [{ settings }, { stats }] = await Promise.all([
    loadMediaStorageSettings(supabase),
    loadMediaLibraryStats(supabase),
  ]);

  return {
    ok: true,
    message: "Storage status refreshed from environment and database metadata.",
    error: null,
    settings,
    envStatus: getMediaStorageEnvStatus(),
    stats,
  };
}
