import "@/styles/common/booking/booking-summary.css";
import "@/styles/common/booking/booking.css";

import type { Metadata } from "next";
import { HotelBookingPageClient } from "@/components/hotels/HotelBookingPageClient";

export const instant = false;

export const metadata: Metadata = {
  title: "Hotel booking",
  description: "Complete your hotel booking details.",
};

type PageProps = {
  params: Promise<{ sessionId: string }>;
};

export default async function HotelBookingPage({ params }: PageProps) {
  const { sessionId } = await params;
  return <HotelBookingPageClient sessionId={sessionId} />;
}
