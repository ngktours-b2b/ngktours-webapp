import "@/styles/common/booking/booking-summary.css";
import "@/styles/pages/cart/cart.css";

import type { ReactNode } from "react";
import { requireStorefrontPriceAccess } from "@/lib/auth/require-storefront-prices";

export default async function CheckoutLayout({ children }: { children: ReactNode }) {
  await requireStorefrontPriceAccess({ nextPath: "/checkout/travellers" });
  return children;
}
