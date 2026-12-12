import type { VerifiedStaffContext } from "@/types/rbac";

/**
 * Tours master-data CMS authorization.
 * Reuses existing `cms.content.manage` permission + Super Admin pattern.
 * Must be paired with `getVerifiedCmsContext()` / `getCachedVerifiedCmsContext()`
 * so TMS-only users never receive CMS access.
 */
export function canManageCmsTourMasterData(
  staff: VerifiedStaffContext | null | undefined,
): boolean {
  if (!staff) return false;
  if (staff.roleSlugs.includes("super_admin")) return true;
  return staff.permissions.includes("cms.content.manage");
}
