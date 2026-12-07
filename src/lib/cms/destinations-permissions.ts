import type { VerifiedStaffContext } from "@/types/rbac";

/**
 * Destination create/update/delete authorization.
 * Super admins always pass. All other staff need explicit
 * `cms.destinations.manage` — admin / media / content roles alone are insufficient.
 */
export function canManageCmsDestinations(
  staff: VerifiedStaffContext | null | undefined,
): boolean {
  if (!staff) return false;
  if (staff.roleSlugs.includes("super_admin")) return true;
  return staff.permissions.includes("cms.destinations.manage");
}
