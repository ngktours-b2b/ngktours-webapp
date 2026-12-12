import "server-only";

import { canViewStorefrontPrices } from "@/lib/auth/storefront-prices";
import { getCachedMfaVerifiedStorefrontUser } from "@/lib/auth/staff-auth";
import { getOptionalSupabasePublicEnv } from "@/lib/env";

/** Server helper: whether the current storefront session may see prices. */
export async function loadCanViewStorefrontPrices(): Promise<boolean> {
  if (!getOptionalSupabasePublicEnv()) return false;
  try {
    const user = await getCachedMfaVerifiedStorefrontUser();
    return canViewStorefrontPrices(user);
  } catch {
    return false;
  }
}
