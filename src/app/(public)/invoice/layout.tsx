import type { ReactNode } from "react";
import { ToursBookingProvider } from "@/lib/tours/booking-store";

export const instant = false;

export default function InvoiceLayout({ children }: { children: ReactNode }) {
  return <ToursBookingProvider>{children}</ToursBookingProvider>;
}
