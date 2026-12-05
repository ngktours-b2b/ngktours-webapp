import type { Metadata } from "next";
import type { ReactNode } from "react";
import { TransfersBookingProvider } from "@/lib/transfers/booking-store";
import { BRAND_NAME } from "@/lib/brand";

export const metadata: Metadata = {
  title: {
    default: "Transfers",
    template: `%s | ${BRAND_NAME}`,
  },
};

export const instant = false;

export default function TransfersLayout({ children }: { children: ReactNode }) {
  return <TransfersBookingProvider>{children}</TransfersBookingProvider>;
}
