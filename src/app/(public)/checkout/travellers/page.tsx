import "@/styles/common/booking/booking.css";

import type { Metadata } from "next";
import { CheckoutTravellersClient } from "@/components/checkout/CheckoutTravellersClient";

export const metadata: Metadata = {
  title: "Traveller Information",
  description: "Enter lead guest and traveller details to continue to payment.",
};

export default function CheckoutTravellersPage() {
  return <CheckoutTravellersClient />;
}
