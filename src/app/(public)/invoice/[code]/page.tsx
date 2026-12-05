import "@/styles/common/booking/booking-summary.css";
import "@/styles/pages/cart/cart.css";

import type { Metadata } from "next";
import { UnifiedInvoiceView } from "@/components/checkout/UnifiedInvoiceView";

export const metadata: Metadata = {
  title: "Booking Invoice",
  description: "Your confirmed NGK Tours booking invoice and itinerary.",
};

export default async function UnifiedInvoicePage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return <UnifiedInvoiceView code={code} />;
}
