import type { VerifiedStorefrontUser } from "@/types/rbac";

/**
 * B2B / staff price visibility for the public storefront.
 *
 * `VerifiedStorefrontUser` is already restricted to active staff or agents with
 * TMS eligibility. Invited, suspended, deactivated, rejected, and anonymous
 * callers never produce this object — treat null as no access.
 *
 * Currency switching must call this gate before any conversion or price props.
 */
export function canViewStorefrontPrices(
  user: VerifiedStorefrontUser | null | undefined,
): boolean {
  if (!user) return false;
  if (user.status !== "active") return false;
  return user.accountType === "staff" || user.accountType === "agent";
}
