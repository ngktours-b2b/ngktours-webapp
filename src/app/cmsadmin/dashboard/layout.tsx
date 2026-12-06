import { redirect } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { CmsDashboardShell } from "@/components/cms/CmsDashboardShell";
import {
  CmsDashboardShellSkeleton,
  CmsPageContentSkeleton,
} from "@/components/cms/CmsPageContentSkeleton";
import { assertMfaSatisfied } from "@/lib/auth/mfa-gate";
import { getCachedVerifiedCmsContext } from "@/lib/auth/staff-auth";
import { getCachedBrandingSettings } from "@/lib/cms/branding";
import { getCachedSupabaseServerClient } from "@/lib/supabase/server";
import "@/styles/pages/cms/shell.css";

// CMS auth uses cookies/session; allow a blocking layout so we do not flash a
// full-shell skeleton on every soft navigation between dashboard options.
export const instant = false;

async function ProtectedCmsLayoutGate({ children }: { children: ReactNode }) {
  const supabase = await getCachedSupabaseServerClient();
  const mfa = await assertMfaSatisfied(supabase);
  if (mfa.ok === false && mfa.reason === "mfa_required") {
    // Incomplete MFA → back to login (password form). OTP is only shown
    // immediately after Sign In in the client; a refresh resets to password.
    redirect("/cmsadmin");
  }

  const [staff, brandingResult] = await Promise.all([
    getCachedVerifiedCmsContext(),
    getCachedBrandingSettings(),
  ]);

  if (!staff) {
    redirect("/cmsadmin");
  }

  return (
    <CmsDashboardShell staff={staff} branding={brandingResult.branding}>
      <Suspense fallback={<CmsPageContentSkeleton />}>{children}</Suspense>
    </CmsDashboardShell>
  );
}

export default function CmsDashboardLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={<CmsDashboardShellSkeleton />}>
      <ProtectedCmsLayoutGate>{children}</ProtectedCmsLayoutGate>
    </Suspense>
  );
}
