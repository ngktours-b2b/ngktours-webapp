import Link from "next/link";
import type { ReactNode } from "react";
import { BrandLogo } from "@/components/branding/BrandLogo";
import { MaterialIcon } from "@/components/ui/MaterialIcon";
import type { BrandingSettings } from "@/types/branding";

type CmsAuthShellProps = {
  branding: BrandingSettings;
  children: ReactNode;
};

/**
 * Shared CMS auth chrome (login + OTP) — left form column, right brand panel.
 */
export function CmsAuthShell({ branding, children }: CmsAuthShellProps) {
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
          <div className="mb-8 lg:hidden">
            <BrandLogo
              branding={branding}
              src={branding.logoCmsPath}
              size={branding.logoCmsSize}
              freeHeightPx={branding.logoCmsFreeHeightPx}
              priority
              maxWidthPx={180}
            />
          </div>

          {children}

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
            <pattern id="cms-auth-grid" width="48" height="48" patternUnits="userSpaceOnUse">
              <path d="M 48 0 L 0 0 0 48" fill="none" stroke="white" strokeWidth="1" />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#cms-auth-grid)" />
        </svg>

        <div className="relative z-10 flex max-w-sm flex-col items-center px-8 text-center">
          <div className="mb-6 [&_img]:[filter:brightness(0)_invert(1)]">
            <BrandLogo
              branding={branding}
              src={branding.logoCmsPath}
              size={branding.logoCmsSize}
              freeHeightPx={branding.logoCmsFreeHeightPx}
              priority
              maxWidthPx={240}
            />
          </div>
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
