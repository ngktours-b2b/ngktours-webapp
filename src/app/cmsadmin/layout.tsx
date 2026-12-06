import type { Metadata } from "next";
import type { ReactNode } from "react";
import { io } from "next/cache";
import { BRAND_NAME } from "@/lib/brand";
import { brandingAssetUrl } from "@/lib/cms/branding-logo";
import { loadBrandingSettings } from "@/lib/cms/branding";

// Keep Instant Navigation enabled for CMS. `instant = false` is reserved for
// booking/invoice provider layouts, not the staff dashboard shell.

export async function generateMetadata(): Promise<Metadata> {
  await io();
  const { branding } = await loadBrandingSettings();
  const favicon = brandingAssetUrl(branding.faviconPath, branding.updatedAt);
  const mark = brandingAssetUrl(branding.logoMarkPath, branding.updatedAt);
  return {
    title: {
      default: `CMS Administration | ${branding.brandName || BRAND_NAME}`,
      template: `%s | ${branding.brandName || BRAND_NAME} CMS`,
    },
    icons: {
      icon: favicon,
      shortcut: favicon,
      apple: mark,
    },
    robots: {
      index: false,
      follow: false,
    },
  };
}

/**
 * Root layout for /cmsadmin. Intentionally does NOT enforce authentication so
 * the /cmsadmin login page remains accessible to unauthenticated visitors.
 * Protected routes under /cmsadmin/dashboard enforce server-side staff RBAC.
 */
export default function CmsAdminRootLayout({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
