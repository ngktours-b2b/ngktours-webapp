import { io } from "next/cache";
import { redirect } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { CmsDashboardShell } from "@/components/cms/CmsDashboardShell";
import {
  CmsDashboardShellSkeleton,
  CmsPageContentSkeleton,
} from "@/components/cms/CmsPageContentSkeleton";
import { getCachedMfaSatisfied } from "@/lib/auth/mfa-gate";
import { getCachedVerifiedCmsContext } from "@/lib/auth/staff-auth";
import { getCachedBrandingSettings } from "@/lib/cms/branding";
import { getCachedTypographySettings } from "@/lib/cms/typography";
import { buildTypographyCssVars } from "@/lib/cms/typography-validation";
import "@/styles/pages/cms/shell.css";

// CMS auth uses cookies/session; allow a blocking layout so we do not flash a
// full-shell skeleton on every soft navigation between dashboard options.
export const instant = false;

async function ProtectedCmsLayoutGate({ children }: { children: ReactNode }) {
  // Establish request-time rendering boundary inside the Suspense boundary
  // before auth/MFA/branding helpers touch cookies or time APIs (Next.js 16.5 Cache Components).
  await io();

  // Public branding and typography settings do not contain protected CMS data;
  // start in parallel while MFA verification runs first. Protected CMS
  // authorization context is never loaded until MFA has been established.
  const brandingPromise = getCachedBrandingSettings();
  const typographyPromise = getCachedTypographySettings();

  const mfa = await getCachedMfaSatisfied();
  if (mfa.ok === false && mfa.reason === "mfa_required") {
    // Incomplete MFA → back to login (password form). OTP is only shown
    // immediately after Sign In in the client; a refresh resets to password.
    redirect("/cmsadmin");
  }

  const [staff, brandingResult, typographyResult] = await Promise.all([
    getCachedVerifiedCmsContext(),
    brandingPromise,
    typographyPromise,
  ]);

  if (!staff) {
    redirect("/cmsadmin");
  }

  return (
    <CmsDashboardShell
      staff={staff}
      branding={brandingResult.branding}
      typographyStyle={buildTypographyCssVars(typographyResult.settings.cms)}
    >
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
