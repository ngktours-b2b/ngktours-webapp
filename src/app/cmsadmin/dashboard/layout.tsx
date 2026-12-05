import { redirect } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { CmsDashboardShell } from "@/components/cms/CmsDashboardShell";
import {
  CmsDashboardShellSkeleton,
  CmsPageContentSkeleton,
} from "@/components/cms/CmsPageContentSkeleton";
import { getCachedVerifiedCmsContext } from "@/lib/auth/staff-auth";
import { getCachedBrandingSettings } from "@/lib/cms/branding";

async function ProtectedCmsLayoutGate({ children }: { children: ReactNode }) {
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
