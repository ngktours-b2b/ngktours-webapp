import type { VerifiedStaffContext } from "@/types/rbac";

export function canManageSmtpSettings(
  staff: VerifiedStaffContext | null | undefined,
): boolean {
  if (!staff) return false;
  if (staff.roleSlugs.includes("super_admin")) return true;
  return staff.permissions.includes("cms.smtp.manage");
}
