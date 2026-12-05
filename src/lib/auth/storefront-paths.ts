import type { VerifiedStorefrontUser } from "@/types/rbac";

export function getStorefrontDashboardPath(
  accountType: VerifiedStorefrontUser["accountType"],
): "/dashboard" | "/agent-dashboard" {
  return accountType === "agent" ? "/agent-dashboard" : "/dashboard";
}

export function getStorefrontDashboardLabel(
  accountType: VerifiedStorefrontUser["accountType"],
): "Dashboard" | "Agent Dashboard" {
  return accountType === "agent" ? "Agent Dashboard" : "Dashboard";
}
