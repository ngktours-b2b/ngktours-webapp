import "@/styles/common/invoice/invoice.css";

import type { Metadata } from "next";
import { HotelInvoicePageClient } from "@/components/hotels/HotelInvoicePageClient";
import { HotelsBookingProvider } from "@/lib/hotels/booking-store";

export const instant = false;

type PageProps = {
  params: Promise<{ code: string }>;
};

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { code } = await params;
  return {
    title: `Hotel Invoice #${code.toUpperCase()}`,
    description: "Hotel booking invoice (frontend mock).",
  };
}

export default async function HotelInvoicePage({ params }: PageProps) {
  const { code } = await params;
  return (
    <HotelsBookingProvider>
      <HotelInvoicePageClient code={code} />
    </HotelsBookingProvider>
  );
}
