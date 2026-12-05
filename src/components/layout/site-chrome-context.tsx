"use client";

import { createContext, useContext, type ReactNode } from "react";

export type SiteChromeContextValue = {
  openFindBooking: () => void;
  openMobileSignIn: () => void;
  signInHref: string;
};

const SiteChromeContext = createContext<SiteChromeContextValue | null>(null);

export function SiteChromeProvider({
  value,
  children,
}: {
  value: SiteChromeContextValue;
  children: ReactNode;
}) {
  return <SiteChromeContext.Provider value={value}>{children}</SiteChromeContext.Provider>;
}

export function useSiteChrome(): SiteChromeContextValue | null {
  return useContext(SiteChromeContext);
}
