import "@/styles/common/booking/booking-summary.css";
import "@/styles/pages/cart/cart.css";

import type { Metadata } from "next";
import { CartPageClient } from "@/components/cart/CartPageClient";

export const metadata: Metadata = {
  title: "Shopping Cart",
  description: "Review your selected tours, packages, hotels, and transfers before checkout.",
};

export default function CartPage() {
  return <CartPageClient />;
}
