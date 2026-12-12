import "@/styles/common/booking/booking-summary.css";
import "@/styles/common/booking/booking.css";

import type { Metadata } from "next";
import { TransferBookingPageClient } from "@/components/transfers/TransferBookingPageClient";
import { requireStorefrontPriceAccess } from "@/lib/auth/require-storefront-prices";

export const instant = false;

export const metadata: Metadata = {
  title: "Transfer booking",
  description: "Complete your transfer booking details.",
};

type PageProps = {
  params: Promise<{ sessionId: string }>;
};

export default async function TransferBookingPage({ params }: PageProps) {
  const { sessionId } = await params;
  await requireStorefrontPriceAccess({
    nextPath: `/transfers/booking/${sessionId}`,
  });
  return <TransferBookingPageClient sessionId={sessionId} />;
}
