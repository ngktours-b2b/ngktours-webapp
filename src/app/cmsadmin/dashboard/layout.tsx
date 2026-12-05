import { redirect } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { CmsDashboardShell } from "@/components/cms/CmsDashboardShell";
import { getVerifiedCmsContext } from "@/lib/auth/staff-auth";
import { loadBrandingSettings } from "@/lib/cms/branding";
import { createSupabaseServerClient } from "@/lib/supabase/server";

async function ProtectedCmsLayoutGate({ children }: { children: ReactNode }) {
  const supabase = await createSupabaseServerClient();
  const staff = await getVerifiedCmsContext(supabase);

  if (!staff) {
    redirect("/cmsadmin");
  }

  const { branding } = await loadBrandingSettings(supabase);

  return (
    <CmsDashboardShell staff={staff} branding={branding}>
      {children}
    </CmsDashboardShell>
  );
}

export default function CmsDashboardLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen w-full items-center justify-center bg-slate-50">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-slate-300 border-t-blue-600" />
        </div>
      }
    >
      <ProtectedCmsLayoutGate>{children}</ProtectedCmsLayoutGate>
    </Suspense>
  );
}
