import type { Metadata } from "next";
import { CheckoutPaymentClient } from "@/components/checkout/CheckoutPaymentClient";

export const metadata: Metadata = {
  title: "Payment",
  description: "Complete payment to confirm your NGK Tours booking.",
};

export default function CheckoutPaymentPage() {
  return <CheckoutPaymentClient />;
}
