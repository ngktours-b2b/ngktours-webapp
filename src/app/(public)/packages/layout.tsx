import type { Metadata } from "next";
import type { ReactNode } from "react";
import { ToursBookingProvider } from "@/lib/tours/booking-store";
import { BRAND_NAME } from "@/lib/brand";

export const metadata: Metadata = {
  title: {
    default: "Packages",
    template: `%s | ${BRAND_NAME}`,
  },
};

/** Booking draft + interactive funnel steps may block the instant shell. */
export const instant = false;

export default function PackagesLayout({ children }: { children: ReactNode }) {
  return <ToursBookingProvider>{children}</ToursBookingProvider>;
}
