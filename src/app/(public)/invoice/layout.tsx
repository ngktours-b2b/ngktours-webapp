import type { ReactNode } from "react";
import { requireStorefrontPriceAccess } from "@/lib/auth/require-storefront-prices";
import { ToursBookingProvider } from "@/lib/tours/booking-store";

export const instant = false;

export default async function InvoiceLayout({
  children,
}: {
  children: ReactNode;
}) {
  await requireStorefrontPriceAccess({ nextPath: "/invoice" });
  return <ToursBookingProvider>{children}</ToursBookingProvider>;
}
