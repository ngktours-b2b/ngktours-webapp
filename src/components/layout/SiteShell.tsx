"use client";

import { useMemo, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { StorefrontAuthModal } from "@/components/auth/StorefrontAuthModal";
import { resolveSafeReturnPath } from "@/lib/auth/safe-return-path";
import { FindBookingModal } from "./FindBookingModal";
import { SiteChromeProvider } from "./site-chrome-context";
import "@/styles/pages/auth/auth.css";

type SiteShellProps = {
  children: ReactNode;
};

/**
 * Stable chrome shell: modal state + context only.
 * Header/footer stream in via Suspense islands in the public layout so `{children}`
 * is never remounted when auth/branding resolve.
 */
export function SiteShell({ children }: SiteShellProps) {
  const pathname = usePathname();
  const [findOpen, setFindOpen] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);

  const returnTo = resolveSafeReturnPath(pathname || "/");
  const chrome = useMemo(
    () => ({
      openFindBooking: () => setFindOpen(true),
      openMobileSignIn: () => setAuthOpen(true),
      signInHref: returnTo === "/" ? "/login" : `/login?next=${encodeURIComponent(returnTo)}`,
    }),
    [returnTo],
  );

  return (
    <SiteChromeProvider value={chrome}>
      {children}
      <FindBookingModal open={findOpen} onClose={() => setFindOpen(false)} />
      <StorefrontAuthModal
        open={authOpen}
        onClose={() => setAuthOpen(false)}
        returnTo={returnTo}
      />
    </SiteChromeProvider>
  );
}
