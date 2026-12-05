import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { CmsConfigMissing } from "@/components/cms/CmsConfigMissing";
import { CmsLoginForm } from "@/components/cms/CmsLoginForm";
import { MaterialIcon } from "@/components/ui/MaterialIcon";
import { getVerifiedCmsContext } from "@/lib/auth/staff-auth";
import { DEFAULT_BRANDING } from "@/lib/brand";
import { loadBrandingSettings } from "@/lib/cms/branding";
import { createOptionalSupabaseServerClient } from "@/lib/supabase/server";
import type { BrandingSettings } from "@/types/branding";

export const metadata: Metadata = {
  title: "Sign In",
};

async function CmsLoginGate() {
  const supabase = await createOptionalSupabaseServerClient();
  if (!supabase) {
    return <CmsConfigMissing />;
  }

  const staffContext = await getVerifiedCmsContext(supabase);

  if (staffContext) {
    redirect("/cmsadmin/dashboard");
  }

  return <CmsLoginForm />;
}

function CmsLoginChrome({ branding }: { branding: BrandingSettings }) {
  return (
    <div className="relative flex min-h-screen w-full flex-col bg-white lg:flex-row">
      <div className="flex w-full flex-1 flex-col px-6 py-8 sm:px-10 lg:w-1/2">
        <div className="mx-auto w-full max-w-md">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 transition hover:text-slate-800"
          >
            <MaterialIcon name="arrow_back" className="text-[18px]" />
            <span>Back to {branding.brandName}</span>
          </Link>
        </div>

        <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center py-10">
          <div className="mb-8 space-y-3">
            <div className="lg:hidden">
              <Image
                src={branding.logoCmsPath}
                alt={branding.brandName}
                width={156}
                height={36}
                className="h-9 w-auto"
                priority
                unoptimized
              />
            </div>

            <span className="inline-flex items-center rounded-full border border-blue-200 bg-blue-50 px-3 py-1 text-xs font-semibold uppercase tracking-wide text-blue-700">
              CMS Administration
            </span>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
              Sign In
            </h1>
            <p className="text-sm text-slate-500">
              Enter your authorized {branding.brandName} staff email and password to access the CMS
              dashboard.
            </p>
          </div>

          <Suspense
            fallback={
              <div className="space-y-4">
                <div className="h-11 w-full animate-pulse rounded-lg bg-slate-100" />
                <div className="h-11 w-full animate-pulse rounded-lg bg-slate-100" />
                <div className="h-11 w-full animate-pulse rounded-lg bg-slate-200" />
              </div>
            }
          >
            <CmsLoginGate />
          </Suspense>

          <p className="mt-8 text-xs text-slate-400">
            Restricted to active {branding.brandName} internal staff accounts. Unauthorized access
            attempts are denied server-side.
          </p>
        </div>
      </div>

      <div className="relative hidden w-full items-center justify-center overflow-hidden bg-[#161950] lg:flex lg:w-1/2">
        <svg
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full opacity-15"
        >
          <defs>
            <pattern id="cms-grid" width="48" height="48" patternUnits="userSpaceOnUse">
              <path d="M 48 0 L 0 0 0 48" fill="none" stroke="white" strokeWidth="1" />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#cms-grid)" />
        </svg>

        <div className="relative z-10 flex max-w-sm flex-col items-center px-8 text-center">
          <Image
            src={branding.logoFooterPath}
            alt={branding.brandName}
            width={220}
            height={50}
            className="mb-6 h-12 w-auto"
            priority
            unoptimized
          />
          <h2 className="mb-2 text-lg font-semibold text-white">
            B2B Travel Platform &amp; CMS
          </h2>
          <p className="text-sm leading-relaxed text-slate-300">
            Centralized staff portal for website content, travel catalog administration, and
            internal operations.
          </p>
        </div>
      </div>
    </div>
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
