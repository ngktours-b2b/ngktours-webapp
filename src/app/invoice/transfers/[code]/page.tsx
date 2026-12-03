import "@/styles/common/invoice/invoice.css";

import type { Metadata } from "next";
import { TransferInvoicePageClient } from "@/components/transfers/TransferInvoicePageClient";
import { TransfersBookingProvider } from "@/lib/transfers/booking-store";

export const instant = false;

type PageProps = {
  params: Promise<{ code: string }>;
};

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { code } = await params;
  return {
    title: `Transfer Invoice #${code.toUpperCase()}`,
    description: "Transfer booking invoice (frontend mock).",
  };
}

export default async function TransferInvoicePage({ params }: PageProps) {
  const { code } = await params;
  return (
    <TransfersBookingProvider>
      <TransferInvoicePageClient code={code} />
    </TransfersBookingProvider>
  );
}
