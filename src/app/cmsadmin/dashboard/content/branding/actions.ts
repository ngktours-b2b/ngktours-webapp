"use server";

import { revalidatePath, revalidateTag, updateTag } from "next/cache";
import { getVerifiedCmsContext } from "@/lib/auth/staff-auth";
import { DEFAULT_BRANDING } from "@/lib/brand";
import { CMS_BRANDING_CACHE_TAG, loadFreshBrandingSettings } from "@/lib/cms/branding";
import { findMediaByObjectKey } from "@/lib/cms/media";
import { extractObjectKeyFromPublicUrl } from "@/lib/media/media-url";
import {
  detectMimeFromBytes,
  mediaKindFromMime,
  mimeMatchesDeclared,
} from "@/lib/media/mime";
import { buildMediaObjectKey } from "@/lib/media/object-keys";
import { enforceMediaRateLimit } from "@/lib/media/rate-limit";
import { getConfiguredR2 } from "@/lib/media/r2-client";
import { deleteR2Object, putR2Object } from "@/lib/media/r2-service";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  mapSafeAdminError,
  parseAssetPath,
  parseBoundedText,
  parseBrandDomain,
  parseEmail,
  parseOptionalHttpUrl,
  parseSupportPhone,
} from "@/lib/validation/cms";
import {
  BRANDING_LOGO_SLOTS,
  isBrandingLogoSize,
  type BrandingLogoSize,
  type BrandingLogoSlot,
  type BrandingSettings,
} from "@/types/branding";
import type { MediaRole } from "@/types/media";
import type { Database } from "@/types/database.types";
import type { SupabaseClient } from "@supabase/supabase-js";

type LogoSizeField =
  | "logo_header"
  | "logo_header_overlay"
  | "logo_footer"
  | "logo_cms"
  | "logo_mark";

function parseLogoSizeField(
  formData: FormData,
  field: LogoSizeField,
): { ok: true; size: BrandingLogoSize; freeHeightPx: number | null } | { ok: false; error: string } {
  const rawSize = formData.get(`${field}_size`);
  const sizeValue = typeof rawSize === "string" ? rawSize.trim().toLowerCase() : "";
  if (!isBrandingLogoSize(sizeValue)) {
    return { ok: false, error: `${field.replaceAll("_", " ")} size must be sm, md, lg, or free.` };
  }

  if (sizeValue !== "free") {
    return { ok: true, size: sizeValue, freeHeightPx: null };
  }

  const rawHeight = formData.get(`${field}_free_height_px`);
  const heightText = typeof rawHeight === "string" ? rawHeight.trim() : "";
  const height = Number.parseInt(heightText, 10);
  if (!Number.isFinite(height) || height < 16 || height > 120) {
    return {
      ok: false,
      error: `${field.replaceAll("_", " ")} free height must be between 16 and 120 pixels.`,
    };
  }
  return { ok: true, size: sizeValue, freeHeightPx: height };
}

export type BrandingMutationState = {
  ok: boolean;
  message: string | null;
  error: string | null;
};

const ALLOWED_LOGO_MIME_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/svg+xml",
  "image/x-icon",
  "image/vnd.microsoft.icon",
]);

const MAX_LOGO_BYTES = 2 * 1024 * 1024;

const DEFAULT_PATH_BY_SLOT: Record<BrandingLogoSlot, string> = {
  logo_header_path: DEFAULT_BRANDING.logoHeaderPath,
  logo_header_overlay_path: DEFAULT_BRANDING.logoHeaderOverlayPath,
  logo_footer_path: DEFAULT_BRANDING.logoFooterPath,
  logo_cms_path: DEFAULT_BRANDING.logoCmsPath,
  logo_mark_path: DEFAULT_BRANDING.logoMarkPath,
  favicon_path: DEFAULT_BRANDING.faviconPath,
};

const SLOT_LABEL: Record<BrandingLogoSlot, string> = {
  logo_header_path: "Header logo (with background)",
  logo_header_overlay_path: "Header logo (transparent / overlay)",
  logo_footer_path: "Storefront footer logo",
  logo_cms_path: "CMS header logo",
  logo_mark_path: "Brand mark",
  favicon_path: "Favicon",
};

const SLOT_CONTENT_SLUG: Record<BrandingLogoSlot, string> = {
  logo_header_path: "logo-header",
  logo_header_overlay_path: "logo-header-overlay",
  logo_footer_path: "logo-footer",
  logo_cms_path: "logo-cms",
  logo_mark_path: "logo-mark",
  favicon_path: "favicon",
};

function mediaRoleForSlot(slot: BrandingLogoSlot): MediaRole {
  switch (slot) {
    case "favicon_path":
      return "favicon";
    case "logo_mark_path":
      return "mark";
    default:
      return "logo";
  }
}

function pathForSlot(branding: BrandingSettings, slot: BrandingLogoSlot): string {
  switch (slot) {
    case "logo_header_path":
      return branding.logoHeaderPath;
    case "logo_header_overlay_path":
      return branding.logoHeaderOverlayPath;
    case "logo_footer_path":
      return branding.logoFooterPath;
    case "logo_cms_path":
      return branding.logoCmsPath;
    case "logo_mark_path":
      return branding.logoMarkPath;
    case "favicon_path":
      return branding.faviconPath;
  }
}

function canManageBranding(permissions: string[], roleSlugs: string[]): boolean {
  if (roleSlugs.includes("super_admin")) return true;
  return (
    permissions.includes("cms.branding.manage") || permissions.includes("cms.content.manage")
  );
}

function isDefaultBrandingPath(path: string): boolean {
  const normalized = path.trim();
  return Object.values(DEFAULT_PATH_BY_SLOT).includes(normalized);
}

function revalidateBrandingCaches() {
  updateTag(CMS_BRANDING_CACHE_TAG);
  revalidateTag(CMS_BRANDING_CACHE_TAG, { expire: 0 });
  revalidatePath("/", "layout");
  revalidatePath("/cmsadmin", "layout");
  revalidatePath("/cmsadmin/dashboard");
  revalidatePath("/cmsadmin/dashboard/content/branding");
  revalidatePath("/cmsadmin/dashboard/settings/media-gallery");
}

async function persistBrandingSettings(
  supabase: SupabaseClient<Database>,
  branding: BrandingSettings,
  logoPaths: Record<BrandingLogoSlot, string>,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const { error } = await supabase.rpc("admin_update_cms_branding", {
    p_brand_name: branding.brandName,
    p_brand_tagline: branding.brandTagline,
    p_brand_domain: branding.brandDomain,
    p_logo_header_path: logoPaths.logo_header_path,
    p_logo_header_overlay_path: logoPaths.logo_header_overlay_path,
    p_logo_footer_path: logoPaths.logo_footer_path,
    p_logo_cms_path: logoPaths.logo_cms_path,
    p_logo_mark_path: logoPaths.logo_mark_path,
    p_favicon_path: logoPaths.favicon_path,
    p_logo_header_size: branding.logoHeaderSize,
    p_logo_header_free_height_px: branding.logoHeaderFreeHeightPx,
    p_logo_header_overlay_size: branding.logoHeaderOverlaySize,
    p_logo_header_overlay_free_height_px: branding.logoHeaderOverlayFreeHeightPx,
    p_logo_footer_size: branding.logoFooterSize,
    p_logo_footer_free_height_px: branding.logoFooterFreeHeightPx,
    p_logo_cms_size: branding.logoCmsSize,
    p_logo_cms_free_height_px: branding.logoCmsFreeHeightPx,
    p_logo_mark_size: branding.logoMarkSize,
    p_logo_mark_free_height_px: branding.logoMarkFreeHeightPx,
    p_support_email: branding.supportEmail,
    p_support_phone: branding.supportPhone,
    p_support_address: branding.supportAddress,
    p_social_facebook_url: branding.socialFacebookUrl,
    p_social_instagram_url: branding.socialInstagramUrl,
    p_social_twitter_url: branding.socialTwitterUrl,
    p_social_youtube_url: branding.socialYoutubeUrl,
    p_social_linkedin_url: branding.socialLinkedinUrl,
    p_copyright_text: branding.copyrightText || "All rights reserved.",
  });

  if (error) {
    return {
      ok: false,
      error: mapSafeAdminError(
        error,
        "Unable to save branding settings. Confirm the branding section of database-ngk.sql / database-ngk-patch.sql is applied in Supabase.",
      ),
    };
  }

  return { ok: true };
}

async function cleanupBrandingAsset(
  supabase: SupabaseClient<Database>,
  path: string,
  logoPathsInUse: string[],
): Promise<void> {
  const trimmed = path.trim();
  if (!trimmed || isDefaultBrandingPath(trimmed)) return;

  // Do not delete an asset still referenced by any branding slot after the update.
  const stillUsed = logoPathsInUse.some((value) => value.trim() === trimmed);
  if (stillUsed) return;

  const r2Config = getConfiguredR2();
  const publicBase = r2Config.ok ? r2Config.config.publicUrl : null;
  const objectKey = extractObjectKeyFromPublicUrl(trimmed, publicBase);

  if (objectKey && objectKey.startsWith("branding/")) {
    const media = await findMediaByObjectKey(supabase, objectKey);
    if (media) {
      await supabase.from("cms_media_assets").delete().eq("id", media.id);
    }
    await deleteR2Object(objectKey);
  }
}

/**
 * Upload branding logos to Cloudflare R2 and register them in cms_media_assets
 * so they appear in the Media Gallery (category: branding).
 */
async function uploadLogoFile(
  supabase: SupabaseClient<Database>,
  staffUserId: string,
  slot: BrandingLogoSlot,
  file: File,
): Promise<{ ok: true; path: string } | { ok: false; error: string }> {
  if (!ALLOWED_LOGO_MIME_TYPES.has(file.type)) {
    return {
      ok: false,
      error: "Logo uploads must be PNG, JPG, WEBP, SVG, or ICO files.",
    };
  }
  if (file.size <= 0 || file.size > MAX_LOGO_BYTES) {
    return { ok: false, error: "Logo files must be between 1 byte and 2 MB." };
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const declaredMime = file.type.trim().toLowerCase();
  const detected = detectMimeFromBytes(bytes);
  if (!mimeMatchesDeclared(declaredMime, detected)) {
    return {
      ok: false,
      error: detected
        ? `File content MIME (${detected}) does not match declared type (${declaredMime}).`
        : "Unable to verify file content type from magic bytes.",
    };
  }

  const ext =
    declaredMime === "image/jpeg"
      ? "jpg"
      : declaredMime === "image/svg+xml"
        ? "svg"
        : declaredMime.includes("icon")
          ? "ico"
          : declaredMime.split("/")[1] || "bin";

  // Keep the uploader's display name (e.g. logo.png) in the gallery.
  // Object keys stay unique via buildMediaObjectKey's token — do not rename the original.
  const rawName = file.name.trim().slice(0, 255) || `logo.${ext}`;
  const originalFilename = rawName.includes(".")
    ? rawName
    : `${rawName}.${ext}`;

  const objectKey = buildMediaObjectKey({
    category: "branding",
    mediaRole: mediaRoleForSlot(slot),
    originalFilename,
    mimeType: declaredMime,
    contentSlug: SLOT_CONTENT_SLUG[slot],
  });

  const uploaded = await putR2Object({
    objectKey,
    body: bytes,
    mimeType: declaredMime,
  });

  if (!uploaded.ok) {
    return {
      ok: false,
      error:
        uploaded.code === "missing_config"
          ? "Cloudflare R2 is not configured. Set R2_* env vars to upload branding logos."
          : uploaded.message,
    };
  }

  const { data, error } = await supabase
    .from("cms_media_assets")
    .insert({
      bucket_name: uploaded.bucketName,
      object_key: uploaded.objectKey,
      original_filename: originalFilename,
      mime_type: declaredMime,
      media_kind: mediaKindFromMime(declaredMime),
      file_size: bytes.byteLength,
      width: null,
      height: null,
      category: "branding",
      destination_id: null,
      destination_slug: null,
      content_type: "branding",
      content_id: null,
      content_slug: SLOT_CONTENT_SLUG[slot],
      content_title: SLOT_LABEL[slot],
      media_role: mediaRoleForSlot(slot),
      alt_text: SLOT_LABEL[slot],
      description: `Uploaded from CMS Branding (${SLOT_LABEL[slot]})`,
      is_primary: true,
      status: "ready",
      uploaded_by: staffUserId,
    })
    .select("id")
    .single();

  if (error || !data) {
    await deleteR2Object(uploaded.objectKey);
    return {
      ok: false,
      error: mapSafeAdminError(
        error,
        "Logo reached R2 but could not be registered in the media gallery. Apply the CMS media SQL if needed.",
      ),
    };
  }

  await supabase.rpc("admin_touch_cms_media_last_upload");

  return { ok: true, path: uploaded.publicUrl };
}

export async function updateBrandingSettingsAction(
  _prevState: BrandingMutationState,
  formData: FormData,
): Promise<BrandingMutationState> {
  const supabase = await createSupabaseServerClient();
  const staff = await getVerifiedCmsContext(supabase);

  if (!staff || !canManageBranding(staff.permissions, staff.roleSlugs)) {
    return { ok: false, message: null, error: "You do not have permission to manage branding." };
  }

  const hasLogoUpload = BRANDING_LOGO_SLOTS.some((slot) => {
    const uploaded = formData.get(`upload_${slot}`);
    return uploaded instanceof File && uploaded.size > 0;
  });
  const hasLogoClear = BRANDING_LOGO_SLOTS.some(
    (slot) =>
      formData.get(`reset_${slot}`) === "1" || formData.get(`delete_${slot}`) === "1",
  );
  if (hasLogoUpload) {
    const rate = await enforceMediaRateLimit({
      operation: "branding-upload",
      userId: staff.userId,
    });
    if (!rate.allowed) {
      return { ok: false, message: null, error: rate.errorMessage };
    }
  }
  if (hasLogoClear) {
    const rate = await enforceMediaRateLimit({
      operation: "branding-clear",
      userId: staff.userId,
    });
    if (!rate.allowed) {
      return { ok: false, message: null, error: rate.errorMessage };
    }
  }

  const brandName = parseBoundedText(formData.get("brand_name"), {
    label: "Brand name",
    min: 2,
    max: 80,
  });
  if (!brandName.ok) return { ok: false, message: null, error: brandName.error };

  const brandTagline = parseBoundedText(formData.get("brand_tagline"), {
    label: "Brand tagline",
    min: 0,
    max: 280,
    required: false,
  });
  if (!brandTagline.ok) return { ok: false, message: null, error: brandTagline.error };

  const brandDomain = parseBrandDomain(formData.get("brand_domain"));
  if (!brandDomain.ok) return { ok: false, message: null, error: brandDomain.error };

  const supportEmail = parseEmail(formData.get("support_email"));
  if (!supportEmail.ok) return { ok: false, message: null, error: supportEmail.error };

  const supportPhone = parseSupportPhone(formData.get("support_phone"));
  if (!supportPhone.ok) return { ok: false, message: null, error: supportPhone.error };

  const supportAddress = parseBoundedText(formData.get("support_address"), {
    label: "Support address",
    min: 0,
    max: 240,
    required: false,
  });
  if (!supportAddress.ok) return { ok: false, message: null, error: supportAddress.error };

  const copyrightText = parseBoundedText(formData.get("copyright_text"), {
    label: "Copyright text",
    min: 0,
    max: 160,
    required: false,
  });
  if (!copyrightText.ok) return { ok: false, message: null, error: copyrightText.error };

  const facebook = parseOptionalHttpUrl(formData.get("social_facebook_url"), "Facebook URL");
  if (!facebook.ok) return { ok: false, message: null, error: facebook.error };
  const instagram = parseOptionalHttpUrl(formData.get("social_instagram_url"), "Instagram URL");
  if (!instagram.ok) return { ok: false, message: null, error: instagram.error };
  const twitter = parseOptionalHttpUrl(formData.get("social_twitter_url"), "X / Twitter URL");
  if (!twitter.ok) return { ok: false, message: null, error: twitter.error };
  const youtube = parseOptionalHttpUrl(formData.get("social_youtube_url"), "YouTube URL");
  if (!youtube.ok) return { ok: false, message: null, error: youtube.error };
  const linkedin = parseOptionalHttpUrl(formData.get("social_linkedin_url"), "LinkedIn URL");
  if (!linkedin.ok) return { ok: false, message: null, error: linkedin.error };

  const previous = await loadFreshBrandingSettings();
  const previousPaths: Record<BrandingLogoSlot, string> = {
    logo_header_path: previous.branding.logoHeaderPath,
    logo_header_overlay_path: previous.branding.logoHeaderOverlayPath,
    logo_footer_path: previous.branding.logoFooterPath,
    logo_cms_path: previous.branding.logoCmsPath,
    logo_mark_path: previous.branding.logoMarkPath,
    favicon_path: previous.branding.faviconPath,
  };

  const logoPaths: Record<BrandingLogoSlot, string> = {
    logo_header_path: "",
    logo_header_overlay_path: "",
    logo_footer_path: "",
    logo_cms_path: "",
    logo_mark_path: "",
    favicon_path: "",
  };

  const replacedSlots: BrandingLogoSlot[] = [];

  for (const slot of BRANDING_LOGO_SLOTS) {
    const resetRequested = formData.get(`reset_${slot}`) === "1";
    const deleteRequested = formData.get(`delete_${slot}`) === "1";
    const uploaded = formData.get(`upload_${slot}`);
    const existingPath = parseAssetPath(formData.get(slot), slot.replaceAll("_", " "));

    if (!existingPath.ok) {
      return { ok: false, message: null, error: existingPath.error };
    }

    if (resetRequested || deleteRequested) {
      logoPaths[slot] = DEFAULT_PATH_BY_SLOT[slot];
      if (previousPaths[slot] !== logoPaths[slot]) {
        replacedSlots.push(slot);
      }
      continue;
    }

    if (uploaded instanceof File && uploaded.size > 0) {
      const uploadResult = await uploadLogoFile(supabase, staff.userId, slot, uploaded);
      if (!uploadResult.ok) {
        return { ok: false, message: null, error: uploadResult.error };
      }
      logoPaths[slot] = uploadResult.path;
      if (previousPaths[slot] !== uploadResult.path) {
        replacedSlots.push(slot);
      }
      continue;
    }

    logoPaths[slot] = existingPath.data;
  }

  const headerSize = parseLogoSizeField(formData, "logo_header");
  if (!headerSize.ok) return { ok: false, message: null, error: headerSize.error };
  const headerOverlaySize = parseLogoSizeField(formData, "logo_header_overlay");
  if (!headerOverlaySize.ok) return { ok: false, message: null, error: headerOverlaySize.error };
  const footerSize = parseLogoSizeField(formData, "logo_footer");
  if (!footerSize.ok) return { ok: false, message: null, error: footerSize.error };
  const cmsSize = parseLogoSizeField(formData, "logo_cms");
  if (!cmsSize.ok) return { ok: false, message: null, error: cmsSize.error };
  const markSize = parseLogoSizeField(formData, "logo_mark");
  if (!markSize.ok) return { ok: false, message: null, error: markSize.error };

  const nextBranding: BrandingSettings = {
    ...previous.branding,
    brandName: brandName.data,
    brandTagline: brandTagline.data,
    brandDomain: brandDomain.data,
    siteUrl: previous.branding.siteUrl,
    logoHeaderPath: logoPaths.logo_header_path,
    logoHeaderSize: headerSize.size,
    logoHeaderFreeHeightPx: headerSize.freeHeightPx,
    logoHeaderOverlayPath: logoPaths.logo_header_overlay_path,
    logoHeaderOverlaySize: headerOverlaySize.size,
    logoHeaderOverlayFreeHeightPx: headerOverlaySize.freeHeightPx,
    logoFooterPath: logoPaths.logo_footer_path,
    logoFooterSize: footerSize.size,
    logoFooterFreeHeightPx: footerSize.freeHeightPx,
    logoCmsPath: logoPaths.logo_cms_path,
    logoCmsSize: cmsSize.size,
    logoCmsFreeHeightPx: cmsSize.freeHeightPx,
    logoMarkPath: logoPaths.logo_mark_path,
    logoMarkSize: markSize.size,
    logoMarkFreeHeightPx: markSize.freeHeightPx,
    faviconPath: logoPaths.favicon_path,
    supportEmail: supportEmail.data,
    supportPhone: supportPhone.data,
    supportAddress: supportAddress.data,
    socialFacebookUrl: facebook.data,
    socialInstagramUrl: instagram.data,
    socialTwitterUrl: twitter.data,
    socialYoutubeUrl: youtube.data,
    socialLinkedinUrl: linkedin.data,
    copyrightText: copyrightText.data || "All rights reserved.",
  };

  const saved = await persistBrandingSettings(supabase, nextBranding, logoPaths);
  if (!saved.ok) {
    return { ok: false, message: null, error: saved.error };
  }

  const inUse = Object.values(logoPaths);
  for (const slot of replacedSlots) {
    await cleanupBrandingAsset(supabase, previousPaths[slot], inUse);
  }

  revalidateBrandingCaches();

  return {
    ok: true,
    message: "Branding settings saved successfully.",
    error: null,
  };
}

/**
 * Clears a branding logo slot back to the default asset and deletes the previous
 * uploaded image from Cloudflare R2 / Media Gallery.
 */
export async function clearBrandingLogoSlotAction(
  slot: BrandingLogoSlot,
): Promise<BrandingMutationState> {
  if (!(BRANDING_LOGO_SLOTS as readonly string[]).includes(slot)) {
    return { ok: false, message: null, error: "Invalid logo slot." };
  }

  const supabase = await createSupabaseServerClient();
  const staff = await getVerifiedCmsContext(supabase);

  if (!staff || !canManageBranding(staff.permissions, staff.roleSlugs)) {
    return { ok: false, message: null, error: "You do not have permission to manage branding." };
  }

  const rate = await enforceMediaRateLimit({
    operation: "branding-clear",
    userId: staff.userId,
  });
  if (!rate.allowed) {
    return { ok: false, message: null, error: rate.errorMessage };
  }

  const { branding, migrationPending } = await loadFreshBrandingSettings();
  if (migrationPending) {
    return {
      ok: false,
      message: null,
      error: "Branding schema is not applied yet. Run database-ngk-patch.sql in Supabase.",
    };
  }

  const currentPath = pathForSlot(branding, slot);
  if (isDefaultBrandingPath(currentPath)) {
    return {
      ok: true,
      message: `${SLOT_LABEL[slot]} is already using the default asset.`,
      error: null,
    };
  }

  const logoPaths: Record<BrandingLogoSlot, string> = {
    logo_header_path: branding.logoHeaderPath,
    logo_header_overlay_path: branding.logoHeaderOverlayPath,
    logo_footer_path: branding.logoFooterPath,
    logo_cms_path: branding.logoCmsPath,
    logo_mark_path: branding.logoMarkPath,
    favicon_path: branding.faviconPath,
  };
  logoPaths[slot] = DEFAULT_PATH_BY_SLOT[slot];

  const saved = await persistBrandingSettings(supabase, branding, logoPaths);
  if (!saved.ok) {
    return { ok: false, message: null, error: saved.error };
  }

  await cleanupBrandingAsset(supabase, currentPath, Object.values(logoPaths));
  revalidateBrandingCaches();

  return {
    ok: true,
    message: `${SLOT_LABEL[slot]} cleared and previous image deleted.`,
    error: null,
  };
}
