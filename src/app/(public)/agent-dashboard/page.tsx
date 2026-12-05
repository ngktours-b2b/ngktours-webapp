import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { StorefrontDashboardPlaceholder } from "@/components/auth/StorefrontDashboardPlaceholder";
import { getVerifiedStorefrontUserContext } from "@/lib/auth/staff-auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Agent Dashboard",
};

async function AgentDashboardContent() {
  const { enforceLoginMfaOrRedirect } = await import("@/lib/auth/requires-mfa");
  await enforceLoginMfaOrRedirect();

  const supabase = await createSupabaseServerClient();
  const user = await getVerifiedStorefrontUserContext(supabase);

  if (!user) {
    redirect("/login?next=/agent-dashboard");
  }

  if (user.accountType !== "agent") {
    redirect("/dashboard");
  }

  return (
    <StorefrontDashboardPlaceholder
      title="Agent Dashboard"
      greetingName={user.fullName.trim() || user.email}
      workspaceLabel="agent dashboard"
    />
  );
}

export default function AgentDashboardPage() {
  return (
    <div className="container py-10 sm:py-16">
      <Suspense
        fallback={<div className="mx-auto h-64 max-w-xl animate-pulse rounded-2xl bg-slate-100" />}
      >
        <AgentDashboardContent />
      </Suspense>
    </div>
  );
}
