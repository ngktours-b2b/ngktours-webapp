import type { MediaCategory } from "@/types/media";
import type { VerifiedStaffContext } from "@/types/rbac";

export function canManageCmsMedia(staff: VerifiedStaffContext | null | undefined): boolean {
  if (!staff) return false;
  if (staff.roleSlugs.includes("super_admin")) return true;
  return (
    staff.permissions.includes("cms.media.manage") ||
    staff.permissions.includes("cms.content.manage")
  );
}

/** Branding managers may browse/upload/delete assets in the branding media category only. */
export function canManageBrandingMedia(
  staff: VerifiedStaffContext | null | undefined,
): boolean {
  if (!staff) return false;
  if (staff.roleSlugs.includes("super_admin")) return true;
  return (
    staff.permissions.includes("cms.branding.manage") ||
    staff.permissions.includes("cms.content.manage") ||
    staff.permissions.includes("cms.media.manage")
  );
}

export function canAccessCmsMediaCategory(
  staff: VerifiedStaffContext | null | undefined,
  category: MediaCategory | "all" | null | undefined,
): boolean {
  if (canManageCmsMedia(staff)) return true;
  if (!staff) return false;
  if (category === "branding" && canManageBrandingMedia(staff)) return true;
  return false;
}

export function canManageMediaStorageSettings(
  staff: VerifiedStaffContext | null | undefined,
): boolean {
  if (!staff) return false;
  if (staff.roleSlugs.includes("super_admin")) return true;
  if (staff.roleSlugs.includes("admin") && canManageCmsMedia(staff)) return true;
  return staff.permissions.includes("cms.media.manage");
}

/** Matches admin_record_cms_media_connection_test: super admin or cms.media.manage. */
export function canRecordMediaStorageConnectionTest(
  staff: VerifiedStaffContext | null | undefined,
): boolean {
  if (!staff) return false;
  if (staff.roleSlugs.includes("super_admin")) return true;
  return staff.permissions.includes("cms.media.manage");
}
