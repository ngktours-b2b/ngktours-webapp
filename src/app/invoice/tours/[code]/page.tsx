import "@/styles/common/invoice/invoice.css";

import type { Metadata } from "next";
import { TourInvoicePageClient } from "@/components/tours/TourInvoicePageClient";

type PageProps = {
  params: Promise<{ code: string }>;
};

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { code } = await params;
  return {
    title: `Tour Invoice #${code.toUpperCase()}`,
    description: "Tour booking invoice (frontend mock).",
  };
}

export default async function TourInvoicePage({ params }: PageProps) {
  const { code } = await params;
  return <TourInvoicePageClient code={code} />;
}
