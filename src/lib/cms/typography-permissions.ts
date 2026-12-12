import type { VerifiedStaffContext } from "@/types/rbac";

/**
 * Typography settings management authorization.
 * Super admins always pass. All other staff require the explicit
 * `cms.typography.manage` permission.
 */
export function canManageTypographySettings(
  staff: VerifiedStaffContext | null | undefined,
): boolean {
  if (!staff) return false;
  if (staff.roleSlugs.includes("super_admin")) return true;
  return staff.permissions.includes("cms.typography.manage");
}
