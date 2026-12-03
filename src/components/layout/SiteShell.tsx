"use client";

import { useState, type ReactNode } from "react";
import { SiteHeader } from "./SiteHeader";
import { FindBookingModal } from "./FindBookingModal";

export function SiteShell({ children }: { children: ReactNode }) {
  const [findOpen, setFindOpen] = useState(false);

  return (
    <>
      <SiteHeader onFindBooking={() => setFindOpen(true)} />
      <main className="flex-1">{children}</main>
      <FindBookingModal open={findOpen} onClose={() => setFindOpen(false)} />
    </>
  );
}
