import type { PublicTables } from "./database.types";

export type AccountType = "staff" | "agent" | "customer";
export type AccountStatus = "invited" | "active" | "suspended" | "deactivated";
export type RoleScope = "staff" | "agent" | "system";
export type PortalType = "cms" | "tms";

export const SYSTEM_ROLE_SLUGS = [
  "super_admin",
  "admin",
  "content_manager",
  "operations_staff",
  "finance_staff",
  "agent_manager",
  "tms_admin",
  "tms_accounts",
  "tms_reservation",
  "b2b_agent",
] as const;

export type SystemRoleSlug = (typeof SYSTEM_ROLE_SLUGS)[number];

export const PERMISSION_CODES = [
  "dashboard.view",
  "users.read",
  "users.manage",
  "users.delete",
  "roles.read",
  "roles.manage",
  "audit.read",
  "cms.pages.manage",
  "cms.content.manage",
  "cms.branding.manage",
  "cms.media.manage",
  "cms.destinations.manage",
  "cms.smtp.manage",
  "cms.upstash.manage",
  "cms.locales.manage",
  "cms.typography.manage",
  "cms.search_filters.manage",
  "cms.global_items.manage",
  "cms.bulk_pricing.view",
  "cms.bulk_pricing.edit",
  "cms.bulk_pricing.review",
  "cms.seo.manage",
  "cms.navigation.manage",
  "cms.blog.manage",
  "tms.dashboard.view",
  "tms.bookings.read",
  "tms.bookings.manage",
  "tms.tours.manage",
  "tms.packages.manage",
  "tms.hotels.manage",
  "tms.transfers.manage",
  "tms.accounts.read",
  "tms.accounts.manage",
  "tms.agent.portal",
  "agents.manage",
  "erp.reports.read",
  "erp.records.manage",
] as const;

export type PermissionCode = (typeof PERMISSION_CODES)[number];

export type ProfileRow = PublicTables<"profiles">;
export type RoleRow = PublicTables<"roles">;
export type PermissionRow = PublicTables<"permissions">;
export type UserRoleRow = PublicTables<"user_roles">;
export type AuditLogRow = PublicTables<"audit_logs">;

export type VerifiedStaffContext = {
  userId: string;
  email: string;
  fullName: string;
  status: "active";
  accountType: "staff";
  roleSlugs: string[];
  permissions: string[];
};

/**
 * Storefront (/login) TMS portal user — active staff or B2B agent with TMS access.
 * Used until the dedicated TMS dashboard is built.
 */
export type VerifiedStorefrontUser = {
  userId: string;
  email: string;
  fullName: string;
  status: "active";
  accountType: "staff" | "agent";
  roleSlugs: string[];
  permissions: string[];
};
