import type { AccountStatus } from "@/types/rbac";

/**
 * Self-registered B2B agents start as invited until email verification
 * and explicit CMS admin activation (status → active).
 */
export const B2B_SELF_REGISTER_INITIAL_STATUS: AccountStatus = "invited";

/** Storefront login requires an active profile (see get_storefront_auth_context). */
export function canStorefrontAgentSignIn(status: AccountStatus): boolean {
  return status === "active";
}

export function requiresAdminActivation(status: AccountStatus): boolean {
  return status === "invited";
}
