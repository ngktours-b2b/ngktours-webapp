import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { StorefrontAuthPanel } from "@/components/auth/StorefrontAuthPanel";
import { StorefrontLoginPageClient } from "@/components/auth/StorefrontLoginPageClient";
import { CmsConfigMissing } from "@/components/cms/CmsConfigMissing";
import { assertMfaSatisfied } from "@/lib/auth/mfa-gate";
import { resolveSafeReturnPath } from "@/lib/auth/safe-return-path";
import { getVerifiedStorefrontUserContext } from "@/lib/auth/staff-auth";
import { createOptionalSupabaseServerClient } from "@/lib/supabase/server";
import "@/styles/pages/auth/auth.css";

export const metadata: Metadata = {
  title: "Sign In",
};

export const instant = false;

type LoginPageProps = {
  searchParams: Promise<{ next?: string }>;
};

async function StorefrontAuthGate({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const params = await searchParams;
  const returnTo = resolveSafeReturnPath(params.next);

  const supabase = await createOptionalSupabaseServerClient();
  if (!supabase) {
    return <CmsConfigMissing title="Storefront sign-in is not configured" />;
  }

  const user = await getVerifiedStorefrontUserContext(supabase);
  if (user) {
    const mfa = await assertMfaSatisfied(supabase);
    // Only bounce fully MFA-verified users away from login.
    // Incomplete OTP half-sessions stay here so the client can show OTP.
    if (mfa.ok) {
      redirect(returnTo);
    }
  }

  return <StorefrontAuthPanel returnTo={returnTo} />;
}

export default function StorefrontLoginPage({ searchParams }: LoginPageProps) {
  return (
    <StorefrontLoginPageClient>
      <Suspense
        fallback={
          <div className="space-y-4">
            <div className="h-11 w-full animate-pulse rounded-xl bg-slate-100" />
            <div className="h-11 w-full animate-pulse rounded-lg bg-slate-100" />
            <div className="h-11 w-full animate-pulse rounded-lg bg-slate-100" />
            <div className="h-11 w-full animate-pulse rounded-lg bg-slate-200" />
          </div>
        }
      >
        <StorefrontAuthGate searchParams={searchParams} />
      </Suspense>
    </StorefrontLoginPageClient>
  );
}
