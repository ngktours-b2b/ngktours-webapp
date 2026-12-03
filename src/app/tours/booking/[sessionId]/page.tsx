import "@/styles/common/booking/booking-summary.css";
import "@/styles/common/booking/booking.css";

import type { Metadata } from "next";
import { TourBookingPageClient } from "@/components/tours/TourBookingPageClient";

export const metadata: Metadata = {
  title: "Tour booking",
  description: "Complete your tour booking details.",
};

type PageProps = {
  params: Promise<{ sessionId: string }>;
};

export default async function TourBookingPage({ params }: PageProps) {
  const { sessionId } = await params;
  return <TourBookingPageClient sessionId={sessionId} />;
}
