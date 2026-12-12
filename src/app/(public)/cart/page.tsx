import "@/styles/common/booking/booking-summary.css";
import "@/styles/pages/cart/cart.css";

import type { Metadata } from "next";
import { CartPageClient } from "@/components/cart/CartPageClient";
import { requireStorefrontPriceAccess } from "@/lib/auth/require-storefront-prices";

export const metadata: Metadata = {
  title: "Shopping Cart",
  description: "Review your selected tours, packages, hotels, and transfers before checkout.",
};

export default async function CartPage() {
  await requireStorefrontPriceAccess({ nextPath: "/cart" });
  return <CartPageClient />;
}
