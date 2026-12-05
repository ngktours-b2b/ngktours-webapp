import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { CmsAuthShell } from "@/components/cms/CmsAuthShell";
import { CmsConfigMissing } from "@/components/cms/CmsConfigMissing";
import { CmsLoginForm } from "@/components/cms/CmsLoginForm";
import { assertMfaSatisfied } from "@/lib/auth/mfa-gate";
import {
  loadLoginOtpChallenge,
  readMfaChallengeCookie,
} from "@/lib/auth/login-mfa";
import { getVerifiedCmsContext } from "@/lib/auth/staff-auth";
import { DEFAULT_BRANDING } from "@/lib/brand";
import { loadBrandingSettings } from "@/lib/cms/branding";
import { createOptionalSupabaseServerClient } from "@/lib/supabase/server";
import type { BrandingSettings } from "@/types/branding";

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
    if (mfa.ok === false && mfa.reason === "mfa_required") {
      const challengeId = await readMfaChallengeCookie();
      const challenge = challengeId
        ? await loadLoginOtpChallenge(challengeId)
        : null;
      const setupRevealCode =
        process.env.NODE_ENV !== "production" &&
        challenge &&
        !challenge.emailDelivered &&
        challenge.setupRevealCode
          ? challenge.setupRevealCode
          : null;

      if (!challenge) {
        redirect("/auth/verify-otp/ensure");
      }

      return (
        <CmsLoginForm
          brandName={brandName}
          initialStep="otp"
          initialEmail={challenge.email || staffContext.email}
          initialSetupRevealCode={setupRevealCode}
          initialEmailDelivered={challenge.emailDelivered}
        />
      );
    }
    redirect("/cmsadmin/dashboard");
  }

  return <CmsLoginForm brandName={brandName} />;
}

function CmsLoginChrome({ branding }: { branding: BrandingSettings }) {
  return (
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
  );
}

async function CmsLoginWithBranding() {
  const { branding } = await loadBrandingSettings();
  return <CmsLoginChrome branding={branding} />;
}

export default function CmsAdminLoginPage() {
  return (
    <Suspense fallback={<CmsLoginChrome branding={DEFAULT_BRANDING} />}>
      <CmsLoginWithBranding />
    </Suspense>
  );
}
