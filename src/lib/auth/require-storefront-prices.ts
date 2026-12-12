import "server-only";

import { redirect } from "next/navigation";
import { assertMfaSatisfied } from "@/lib/auth/mfa-gate";
import { canViewStorefrontPrices } from "@/lib/auth/storefront-prices";
import { getVerifiedStorefrontUserContext } from "@/lib/auth/staff-auth";
import { getOptionalSupabasePublicEnv } from "@/lib/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * Gate cart / checkout / booking routes. Unauthorized users never receive
 * price-bearing pages for these flows.
 */
export async function requireStorefrontPriceAccess(options?: {
  nextPath?: string;
}): Promise<void> {
  if (!getOptionalSupabasePublicEnv()) {
    redirect("/login");
  }

  const supabase = await createSupabaseServerClient();
  const mfa = await assertMfaSatisfied(supabase);
  if (!mfa.ok) {
    const next = options?.nextPath
      ? `?next=${encodeURIComponent(options.nextPath)}`
      : "";
    redirect(`/login${next}`);
  }

  const user = await getVerifiedStorefrontUserContext(supabase);
  if (!canViewStorefrontPrices(user)) {
    const next = options?.nextPath
      ? `?next=${encodeURIComponent(options.nextPath)}`
      : "";
    redirect(`/login${next}`);
  }
}
