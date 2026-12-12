import "server-only";

import type { VerifiedStaffContext } from "@/types/rbac";

export function canManageGlobalItems(
  staff: VerifiedStaffContext | null | undefined,
): boolean {
  if (!staff) return false;
  if (staff.roleSlugs.includes("super_admin")) return true;
  if (staff.roleSlugs.includes("admin")) return true;
  return staff.permissions.includes("cms.global_items.manage");
}
