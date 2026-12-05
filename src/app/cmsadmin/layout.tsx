import type { Metadata } from "next";
import type { ReactNode } from "react";
import { BRAND_NAME } from "@/lib/brand";

// Keep Instant Navigation enabled for CMS. `instant = false` is reserved for
// booking/invoice provider layouts, not the staff dashboard shell.

export const metadata: Metadata = {
  title: {
    default: `CMS Administration | ${BRAND_NAME}`,
    template: `%s | ${BRAND_NAME} CMS`,
  },
  robots: {
    index: false,
    follow: false,
  },
};

/**
 * Root layout for /cmsadmin. Intentionally does NOT enforce authentication so
 * the /cmsadmin login page remains accessible to unauthenticated visitors.
 * Protected routes under /cmsadmin/dashboard enforce server-side staff RBAC.
 */
export default function CmsAdminRootLayout({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
