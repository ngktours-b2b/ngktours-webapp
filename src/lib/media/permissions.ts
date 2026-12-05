import type { VerifiedStaffContext } from "@/types/rbac";

export function canManageCmsMedia(staff: VerifiedStaffContext | null | undefined): boolean {
  if (!staff) return false;
  if (staff.roleSlugs.includes("super_admin")) return true;
  return (
    staff.permissions.includes("cms.media.manage") ||
    staff.permissions.includes("cms.content.manage")
  );
}

export function canManageMediaStorageSettings(
  staff: VerifiedStaffContext | null | undefined,
): boolean {
  if (!staff) return false;
  if (staff.roleSlugs.includes("super_admin")) return true;
  if (staff.roleSlugs.includes("admin") && canManageCmsMedia(staff)) return true;
  return staff.permissions.includes("cms.media.manage");
}
