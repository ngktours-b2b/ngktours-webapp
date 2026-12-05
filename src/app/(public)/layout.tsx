import { Suspense, type ReactNode } from "react";
import { SiteShell } from "@/components/layout/SiteShell";
import { SiteFooter } from "@/components/layout/SiteFooter";
import { CartProvider } from "@/components/cart/CartProvider";
import { StorefrontAuthProvider } from "@/lib/auth/storefront-auth-context";
import { getVerifiedStorefrontUserContext } from "@/lib/auth/staff-auth";
import { DEFAULT_BRANDING } from "@/lib/brand";
import { loadBrandingSettings } from "@/lib/cms/branding";
import { getOptionalSupabasePublicEnv } from "@/lib/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { BrandingSettings } from "@/types/branding";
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

function PublicChrome({
  children,
  initialUser,
  branding,
}: {
  children: ReactNode;
  initialUser: VerifiedStorefrontUser | null;
  branding: BrandingSettings;
}) {
  return (
    <StorefrontAuthProvider
      key={initialUser?.userId ?? "signed-out"}
      initialUser={initialUser}
    >
      <SiteShell branding={branding}>{children}</SiteShell>
      <SiteFooter branding={branding} />
    </StorefrontAuthProvider>
  );
}

async function PublicLayoutWithAuth({ children }: { children: ReactNode }) {
  const [initialUser, brandingResult] = await Promise.all([
    loadInitialStorefrontUser(),
    loadBrandingSettings(),
  ]);

  return (
    <PublicChrome initialUser={initialUser} branding={brandingResult.branding}>
      {children}
    </PublicChrome>
  );
}

export default function PublicLayout({ children }: { children: ReactNode }) {
  return (
    <CartProvider>
      <Suspense
        fallback={
          <PublicChrome initialUser={null} branding={DEFAULT_BRANDING}>
            {children}
          </PublicChrome>
        }
      >
        <PublicLayoutWithAuth>{children}</PublicLayoutWithAuth>
      </Suspense>
    </CartProvider>
  );
}
