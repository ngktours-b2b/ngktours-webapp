import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { StorefrontDashboardPlaceholder } from "@/components/auth/StorefrontDashboardPlaceholder";
import { getVerifiedStorefrontUserContext } from "@/lib/auth/staff-auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Dashboard",
};

async function StaffDashboardContent() {
  const { enforceLoginMfaOrRedirect } = await import("@/lib/auth/requires-mfa");
  await enforceLoginMfaOrRedirect();

  const supabase = await createSupabaseServerClient();
  const user = await getVerifiedStorefrontUserContext(supabase);

  if (!user) {
    redirect("/login?next=/dashboard");
  }

  if (user.accountType === "agent") {
    redirect("/agent-dashboard");
  }

  return (
    <StorefrontDashboardPlaceholder
      title="Dashboard"
      greetingName={user.fullName.trim() || user.email}
      workspaceLabel="staff dashboard"
    />
  );
}

export default function StaffDashboardPage() {
  return (
    <div className="container py-10 sm:py-16">
      <Suspense
        fallback={<div className="mx-auto h-64 max-w-xl animate-pulse rounded-2xl bg-slate-100" />}
      >
        <StaffDashboardContent />
      </Suspense>
    </div>
  );
}
