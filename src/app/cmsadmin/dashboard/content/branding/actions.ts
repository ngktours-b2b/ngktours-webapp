"use server";

import { revalidatePath, revalidateTag, updateTag } from "next/cache";
import { getVerifiedCmsContext } from "@/lib/auth/staff-auth";
import { DEFAULT_BRANDING } from "@/lib/brand";
import { CMS_BRANDING_CACHE_TAG } from "@/lib/cms/branding";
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
  CMS_BRANDING_STORAGE_BUCKET,
  isBrandingLogoSize,
  type BrandingLogoSize,
  type BrandingLogoSlot,
} from "@/types/branding";

type LogoSizeField =
  | "logo_header"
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
  logo_footer_path: DEFAULT_BRANDING.logoFooterPath,
  logo_cms_path: DEFAULT_BRANDING.logoCmsPath,
  logo_mark_path: DEFAULT_BRANDING.logoMarkPath,
  favicon_path: DEFAULT_BRANDING.faviconPath,
};

function canManageBranding(permissions: string[], roleSlugs: string[]): boolean {
  if (roleSlugs.includes("super_admin")) return true;
  return (
    permissions.includes("cms.branding.manage") || permissions.includes("cms.content.manage")
  );
}

function extensionForMime(mime: string): string {
  switch (mime) {
    case "image/png":
      return "png";
    case "image/jpeg":
      return "jpg";
    case "image/webp":
      return "webp";
    case "image/svg+xml":
      return "svg";
    case "image/x-icon":
    case "image/vnd.microsoft.icon":
      return "ico";
    default:
      return "bin";
  }
}

async function uploadLogoFile(
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>,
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

  const ext = extensionForMime(file.type);
  const objectPath = `${slot}/${Date.now()}-${crypto.randomUUID()}.${ext}`;
  const bytes = new Uint8Array(await file.arrayBuffer());

  const { error } = await supabase.storage
    .from(CMS_BRANDING_STORAGE_BUCKET)
    .upload(objectPath, bytes, {
      contentType: file.type,
      upsert: false,
      cacheControl: "3600",
    });

  if (error) {
    return {
      ok: false,
      error: mapSafeAdminError(error, "Unable to upload the logo file. Please try again."),
    };
  }

  const { data } = supabase.storage.from(CMS_BRANDING_STORAGE_BUCKET).getPublicUrl(objectPath);
  return { ok: true, path: data.publicUrl };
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

  const logoPaths: Record<BrandingLogoSlot, string> = {
    logo_header_path: "",
    logo_footer_path: "",
    logo_cms_path: "",
    logo_mark_path: "",
    favicon_path: "",
  };

  for (const slot of BRANDING_LOGO_SLOTS) {
    const resetRequested = formData.get(`reset_${slot}`) === "1";
    const uploaded = formData.get(`upload_${slot}`);
    const existingPath = parseAssetPath(formData.get(slot), slot.replaceAll("_", " "));

    if (!existingPath.ok) {
      return { ok: false, message: null, error: existingPath.error };
    }

    if (resetRequested) {
      logoPaths[slot] = DEFAULT_PATH_BY_SLOT[slot];
      continue;
    }

    if (uploaded instanceof File && uploaded.size > 0) {
      const uploadResult = await uploadLogoFile(supabase, slot, uploaded);
      if (!uploadResult.ok) {
        return { ok: false, message: null, error: uploadResult.error };
      }
      logoPaths[slot] = uploadResult.path;
      continue;
    }

    logoPaths[slot] = existingPath.data;
  }

  const headerSize = parseLogoSizeField(formData, "logo_header");
  if (!headerSize.ok) return { ok: false, message: null, error: headerSize.error };
  const footerSize = parseLogoSizeField(formData, "logo_footer");
  if (!footerSize.ok) return { ok: false, message: null, error: footerSize.error };
  const cmsSize = parseLogoSizeField(formData, "logo_cms");
  if (!cmsSize.ok) return { ok: false, message: null, error: cmsSize.error };
  const markSize = parseLogoSizeField(formData, "logo_mark");
  if (!markSize.ok) return { ok: false, message: null, error: markSize.error };

  const { error } = await supabase.rpc("admin_update_cms_branding", {
    p_brand_name: brandName.data,
    p_brand_tagline: brandTagline.data,
    p_brand_domain: brandDomain.data,
    p_logo_header_path: logoPaths.logo_header_path,
    p_logo_footer_path: logoPaths.logo_footer_path,
    p_logo_cms_path: logoPaths.logo_cms_path,
    p_logo_mark_path: logoPaths.logo_mark_path,
    p_favicon_path: logoPaths.favicon_path,
    p_logo_header_size: headerSize.size,
    p_logo_header_free_height_px: headerSize.freeHeightPx,
    p_logo_footer_size: footerSize.size,
    p_logo_footer_free_height_px: footerSize.freeHeightPx,
    p_logo_cms_size: cmsSize.size,
    p_logo_cms_free_height_px: cmsSize.freeHeightPx,
    p_logo_mark_size: markSize.size,
    p_logo_mark_free_height_px: markSize.freeHeightPx,
    p_support_email: supportEmail.data,
    p_support_phone: supportPhone.data,
    p_support_address: supportAddress.data,
    p_social_facebook_url: facebook.data,
    p_social_instagram_url: instagram.data,
    p_social_twitter_url: twitter.data,
    p_social_youtube_url: youtube.data,
    p_social_linkedin_url: linkedin.data,
    p_copyright_text: copyrightText.data || "All rights reserved.",
  });

  if (error) {
    return {
      ok: false,
      message: null,
      error: mapSafeAdminError(
        error,
        "Unable to save branding settings. Confirm the branding section of database-ngk.sql / database-ngk-patch.sql is applied in Supabase.",
      ),
    };
  }

  // Expire cross-request branding cache for storefront + CMS chrome immediately.
  updateTag(CMS_BRANDING_CACHE_TAG);
  revalidateTag(CMS_BRANDING_CACHE_TAG, { expire: 0 });
  revalidatePath("/", "layout");
  revalidatePath("/cmsadmin", "layout");
  revalidatePath("/cmsadmin/dashboard");
  revalidatePath("/cmsadmin/dashboard/content/branding");

  return {
    ok: true,
    message: "Branding settings saved successfully.",
    error: null,
  };
}
