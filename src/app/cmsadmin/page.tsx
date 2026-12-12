import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense, type CSSProperties } from "react";
import { CmsAuthShell } from "@/components/cms/CmsAuthShell";
import { CmsConfigMissing } from "@/components/cms/CmsConfigMissing";
import { CmsLoginForm } from "@/components/cms/CmsLoginForm";
import { assertMfaSatisfied } from "@/lib/auth/mfa-gate";
import { getVerifiedCmsContext } from "@/lib/auth/staff-auth";
import { DEFAULT_BRANDING } from "@/lib/brand";
import { loadBrandingSettings } from "@/lib/cms/branding";
import { getCachedTypographySettings } from "@/lib/cms/typography";
import { buildTypographyCssVars } from "@/lib/cms/typography-validation";
import { createOptionalSupabaseServerClient } from "@/lib/supabase/server";
import type { BrandingSettings } from "@/types/branding";
import { DEFAULT_CMS_TYPOGRAPHY_CONFIG } from "@/types/typography";

export const metadata: Metadata = {
  title: "Sign In",
};

export const instant = false;

async function CmsLoginGate({ brandName }: { brandName: string }) {
  const supabase = await createOptionalSupabaseServerClient();
  if (!supabase) {
    return <CmsConfigMissing />;
  }

  const staffContext = await getVerifiedCmsContext(supabase);

  if (staffContext) {
    const mfa = await assertMfaSatisfied(supabase);
    // Only send fully MFA-verified users to the dashboard.
    // Incomplete OTP half-sessions stay on this page: the client shows OTP
    // right after Sign In, and a browser refresh resets via client detection.
    if (mfa.ok) {
      redirect("/cmsadmin/dashboard");
    }
  }

  return <CmsLoginForm brandName={brandName} />;
}

function CmsLoginChrome({
  branding,
  typographyStyle,
}: {
  branding: BrandingSettings;
  typographyStyle: CSSProperties;
}) {
  return (
    <div className="ngk-typography-scope min-h-screen" style={typographyStyle}>
      <CmsAuthShell branding={branding}>
        <Suspense
          fallback={
            <div className="space-y-4">
              <div className="h-8 w-40 animate-pulse rounded-full bg-slate-100" />
              <div className="h-9 w-56 animate-pulse rounded-lg bg-slate-100" />
              <div className="h-11 w-full animate-pulse rounded-lg bg-slate-100" />
              <div className="h-11 w-full animate-pulse rounded-lg bg-slate-100" />
              <div className="h-11 w-full animate-pulse rounded-lg bg-slate-200" />
            </div>
          }
        >
          <CmsLoginGate brandName={branding.brandName} />
        </Suspense>
      </CmsAuthShell>
    </div>
  );
}

async function CmsLoginWithBranding() {
  const [{ branding }, typographyResult] = await Promise.all([
    loadBrandingSettings(),
    getCachedTypographySettings(),
  ]);
  return (
    <CmsLoginChrome
      branding={branding}
      typographyStyle={buildTypographyCssVars(typographyResult.settings.cms)}
    />
  );
}

export default function CmsAdminLoginPage() {
  return (
    <Suspense
      fallback={
        <CmsLoginChrome
          branding={DEFAULT_BRANDING}
          typographyStyle={buildTypographyCssVars(DEFAULT_CMS_TYPOGRAPHY_CONFIG)}
        />
      }
    >
      <CmsLoginWithBranding />
    </Suspense>
  );
}
