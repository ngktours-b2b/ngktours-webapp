import type { Metadata } from "next";
import type { ReactNode } from "react";
import { HotelsBookingProvider } from "@/lib/hotels/booking-store";
import { BRAND_NAME } from "@/lib/brand";

export const metadata: Metadata = {
  title: {
    default: "NGK Hotels",
    template: `%s | ${BRAND_NAME}`,
  },
};

export const instant = false;

export default function HotelsLayout({ children }: { children: ReactNode }) {
  return <HotelsBookingProvider>{children}</HotelsBookingProvider>;
}
