import { Suspense, type ReactNode } from "react";
import { SiteShell } from "@/components/layout/SiteShell";
import { SiteHeader } from "@/components/layout/SiteHeader";
import { SiteFooter } from "@/components/layout/SiteFooter";
import { StorefrontAuthServerSync } from "@/components/layout/StorefrontAuthServerSync";
import { CartProvider } from "@/components/cart/CartProvider";
import { StorefrontAuthProvider } from "@/lib/auth/storefront-auth-context";
import { getVerifiedStorefrontUserContext } from "@/lib/auth/staff-auth";
import { DEFAULT_BRANDING } from "@/lib/brand";
import { loadBrandingSettings } from "@/lib/cms/branding";
import { getOptionalSupabasePublicEnv } from "@/lib/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { VerifiedStorefrontUser } from "@/types/rbac";

async function loadInitialStorefrontUser(): Promise<VerifiedStorefrontUser | null> {
  if (!getOptionalSupabasePublicEnv()) {
    return null;
  }

  try {
    const supabase = await createSupabaseServerClient();
    return await getVerifiedStorefrontUserContext(supabase);
  } catch {
    return null;
  }
}

/**
 * Auth + branding are request-time (cookies / Supabase). Keep them in a low
 * Suspense island so the page body `{children}` is never painted twice.
 */
async function PublicHeader() {
  const [initialUser, brandingResult] = await Promise.all([
    loadInitialStorefrontUser(),
    loadBrandingSettings(),
  ]);

  return (
    <>
      <StorefrontAuthServerSync user={initialUser} />
      <SiteHeader branding={brandingResult.branding} />
    </>
  );
}

async function PublicFooter() {
  const { branding } = await loadBrandingSettings();
  return <SiteFooter branding={branding} />;
}

export default function PublicLayout({ children }: { children: ReactNode }) {
  return (
    <CartProvider>
      <StorefrontAuthProvider initialUser={null}>
        <SiteShell>
          <Suspense fallback={<SiteHeader branding={DEFAULT_BRANDING} />}>
            <PublicHeader />
          </Suspense>
          <main className="flex-1">{children}</main>
        </SiteShell>
        <Suspense fallback={<SiteFooter branding={DEFAULT_BRANDING} />}>
          <PublicFooter />
        </Suspense>
      </StorefrontAuthProvider>
    </CartProvider>
  );
}
