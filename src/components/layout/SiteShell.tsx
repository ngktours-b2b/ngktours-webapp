"use client";

import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import { StorefrontAuthModal } from "@/components/auth/StorefrontAuthModal";
import { resolveSafeReturnPath } from "@/lib/auth/safe-return-path";
import { DEFAULT_BRANDING } from "@/lib/brand";
import type { BrandingSettings } from "@/types/branding";
import { SiteHeader } from "./SiteHeader";
import { FindBookingModal } from "./FindBookingModal";
import "@/styles/pages/auth/auth.css";

type SiteShellProps = {
  children: ReactNode;
  branding?: BrandingSettings;
};

export function SiteShell({ children, branding = DEFAULT_BRANDING }: SiteShellProps) {
  const pathname = usePathname();
  const [findOpen, setFindOpen] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);

  const returnTo = resolveSafeReturnPath(pathname || "/");

  return (
    <>
      <SiteHeader
        branding={branding}
        onFindBooking={() => setFindOpen(true)}
        onMobileSignIn={() => setAuthOpen(true)}
        signInHref={returnTo === "/" ? "/login" : `/login?next=${encodeURIComponent(returnTo)}`}
      />
      <main className="flex-1">{children}</main>
      <FindBookingModal open={findOpen} onClose={() => setFindOpen(false)} />
      <StorefrontAuthModal
        open={authOpen}
        onClose={() => setAuthOpen(false)}
        returnTo={returnTo}
      />
    </>
  );
}
