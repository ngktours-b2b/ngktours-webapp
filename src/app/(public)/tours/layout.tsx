import type { ReactNode } from "react";
import { ToursBookingProvider } from "@/lib/tours/booking-store";

/** Booking draft + interactive funnel steps may block the instant shell. */
export const instant = false;

export default function ToursLayout({ children }: { children: ReactNode }) {
  return <ToursBookingProvider>{children}</ToursBookingProvider>;
}
