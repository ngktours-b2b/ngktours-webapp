import "@/styles/common/booking/booking-summary.css";
import "@/styles/common/booking/booking.css";

import type { Metadata } from "next";
import { TourBookingPageClient } from "@/components/tours/TourBookingPageClient";
import { requireStorefrontPriceAccess } from "@/lib/auth/require-storefront-prices";

export const metadata: Metadata = {
  title: "Tour booking",
  description: "Complete your tour booking details.",
};

type PageProps = {
  params: Promise<{ sessionId: string }>;
};

export default async function TourBookingPage({ params }: PageProps) {
  const { sessionId } = await params;
  await requireStorefrontPriceAccess({
    nextPath: `/tours/booking/${sessionId}`,
  });
  return <TourBookingPageClient sessionId={sessionId} />;
}
