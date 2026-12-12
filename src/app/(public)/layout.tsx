import type { Metadata } from "next";
import { Suspense, type ReactNode } from "react";
import { cookies } from "next/headers";
import { io } from "next/cache";
import { redirect } from "next/navigation";
import { SiteShell } from "@/components/layout/SiteShell";
import { SiteHeader } from "@/components/layout/SiteHeader";
import { SiteFooter } from "@/components/layout/SiteFooter";
import { StorefrontAuthServerSync } from "@/components/layout/StorefrontAuthServerSync";
import {
  HomePageSkeleton,
  ProductDetailSkeleton,
  StorefrontPageSkeleton,
} from "@/components/ui/PageSkeletons";
import { CartProvider } from "@/components/cart/CartProvider";
import { StorefrontAuthProvider } from "@/lib/auth/storefront-auth-context";
import { StorefrontPreferencesProvider } from "@/lib/auth/storefront-preferences-context";
import { canViewStorefrontPrices } from "@/lib/auth/storefront-prices";
import { getCachedMfaVerifiedStorefrontUser } from "@/lib/auth/staff-auth";
import { DEFAULT_BRANDING } from "@/lib/brand";
import { brandingAssetUrl } from "@/lib/cms/branding-logo";
import { loadBrandingSettings } from "@/lib/cms/branding";
import { getCachedTypographySettings } from "@/lib/cms/typography";
import { buildTypographyCssVars } from "@/lib/cms/typography-validation";
import {
  attachReferencePricesToFeaturedCards,
  collectFeaturedCardTourIds,
} from "@/lib/tours/attach-card-reference-prices";
import { buildStorefrontFeaturedCatalog } from "@/lib/catalog/load-storefront-featured-catalog";
import { StorefrontFeaturedCatalogProvider } from "@/lib/catalog/storefront-featured-catalog-context";
import { getOptionalSupabasePublicEnv } from "@/lib/env";
import { GlobalCountriesProvider } from "@/lib/global-items/countries/global-countries-context";
import { loadEnabledGlobalCountries } from "@/lib/global-items/countries/load-countries";
import { loadStorefrontLocaleCatalog } from "@/lib/i18n/load-storefront-locales";
import { getRequestLocale } from "@/lib/i18n/request-locale";
import {
  createOptionalSupabaseServerClient,
  getCachedVerifiedAuthSession,
} from "@/lib/supabase/server";
import { loadTourCardReferencePrices } from "@/lib/tours/load-tour-card-reference-prices";
import { loadCachedPublishedCmsTours } from "@/lib/tours/load-published-tours";
import {
  adaptPublishedTourToFeaturedCard,
  selectCatalogRepresentativeTours,
  shouldUseMockTourFallback,
} from "@/lib/tours/storefront-cms-tours";
import { CURRENCY_COOKIE_NAME } from "@/types/currency";
import type { VerifiedStorefrontUser } from "@/types/rbac";

export async function generateMetadata(): Promise<Metadata> {
  const { branding } = await loadBrandingSettings();
  const favicon = brandingAssetUrl(branding.faviconPath, branding.updatedAt);
  const mark = brandingAssetUrl(branding.logoMarkPath, branding.updatedAt);
  return {
    title: {
      default: branding.brandName,
      template: `%s | ${branding.brandName}`,
    },
    description: branding.brandTagline,
    icons: {
      icon: favicon,
      shortcut: favicon,
      apple: mark,
    },
  };
}

async function loadInitialStorefrontAuth(): Promise<{
  initialUser: VerifiedStorefrontUser | null;
  checkedAuthUserId: string | null;
}> {
  if (!getOptionalSupabasePublicEnv()) {
    return { initialUser: null, checkedAuthUserId: null };
  }

  try {
    // getCachedMfaVerifiedStorefrontUser() internally calls getCachedVerifiedAuthSession()
    // first, so both share the single per-request getUser(access_token) round-trip.
    const initialUser = await getCachedMfaVerifiedStorefrontUser();
    const { user: verifiedAuthUser } = await getCachedVerifiedAuthSession();
    return {
      initialUser,
      checkedAuthUserId: verifiedAuthUser?.id ?? null,
    };
  } catch {
    return { initialUser: null, checkedAuthUserId: null };
  }
}

async function PublicStorefrontFrame({ children }: { children: ReactNode }) {
  await io();

  const [
    auth,
    brandingResult,
    catalog,
    requestLocale,
    jar,
    globalCountries,
    publishedTours,
  ] = await Promise.all([
    loadInitialStorefrontAuth(),
    loadBrandingSettings(),
    loadStorefrontLocaleCatalog(),
    getRequestLocale(),
    cookies(),
    loadEnabledGlobalCountries(),
    loadCachedPublishedCmsTours(),
  ]);

  const enabledCodes = new Set(catalog.languages.map((l) => l.code));
  if (
    requestLocale.locale !== catalog.defaultLanguageCode &&
    !enabledCodes.has(requestLocale.locale)
  ) {
    redirect(requestLocale.pathnameWithoutLocale || "/");
  }

  const canViewPrices = canViewStorefrontPrices(auth.initialUser);
  let featuredCatalog = buildStorefrontFeaturedCatalog(
    publishedTours,
    canViewPrices,
    requestLocale.locale,
  );

  if (
    canViewPrices &&
    !shouldUseMockTourFallback(publishedTours.status) &&
    publishedTours.status === "ok"
  ) {
    const supabase = await createOptionalSupabaseServerClient();
    if (supabase) {
      const publicCards = selectCatalogRepresentativeTours(
        publishedTours.tours,
      ).map((tour) =>
        adaptPublishedTourToFeaturedCard(tour, requestLocale.locale),
      );
      const tourIds = collectFeaturedCardTourIds(publicCards);
      if (tourIds.length > 0) {
        const priceMap = await loadTourCardReferencePrices(supabase, tourIds);
        featuredCatalog = {
          ...featuredCatalog,
          tourCards: attachReferencePricesToFeaturedCards(publicCards, priceMap),
        };
      } else {
        featuredCatalog = {
          ...featuredCatalog,
          tourCards: publicCards.map((card) => ({
            ...card,
            isMockPricing: false,
          })),
        };
      }
    }
  }
  const currencyCookie = jar.get(CURRENCY_COOKIE_NAME)?.value;
  const initialCurrencyCode =
    canViewPrices &&
    currencyCookie &&
    catalog.selectableCurrencies.some((c) => c.code === currencyCookie)
      ? currencyCookie
      : catalog.defaultCurrencyCode;

  return (
    <StorefrontPreferencesProvider
      locale={requestLocale.locale}
      languages={catalog.languages}
      currencies={catalog.currencies}
      selectableCurrencies={catalog.selectableCurrencies}
      initialCurrencyCode={initialCurrencyCode}
      canViewPrices={canViewPrices}
      defaultLanguageCode={catalog.defaultLanguageCode}
    >
      <StorefrontFeaturedCatalogProvider value={featuredCatalog}>
        <GlobalCountriesProvider countries={globalCountries.countries}>
          <StorefrontAuthServerSync
            user={auth.initialUser}
            checkedAuthUserId={auth.checkedAuthUserId}
          />
          <SiteHeader branding={brandingResult.branding} />
          <main className="flex-1">{children}</main>
          <SiteFooter branding={brandingResult.branding} />
        </GlobalCountriesProvider>
      </StorefrontFeaturedCatalogProvider>
    </StorefrontPreferencesProvider>
  );
}

function renderRouteFallbackSkeleton(pathnameWithoutLocale: string) {
  if (pathnameWithoutLocale === "/") {
    return <HomePageSkeleton />;
  }
  if (/^\/tours\/(?!search$|booking(?:\/|$))[^/]+$/.test(pathnameWithoutLocale)) {
    return <ProductDetailSkeleton variant="tour" />;
  }
  if (/^\/packages\/(?!search$|booking(?:\/|$))[^/]+$/.test(pathnameWithoutLocale)) {
    return <ProductDetailSkeleton variant="package" />;
  }
  if (/^\/NGK-hotels\/(?!search$|booking(?:\/|$))[^/]+$/.test(pathnameWithoutLocale)) {
    return <ProductDetailSkeleton variant="hotel" />;
  }
  if (/^\/transfers\/(?!search$|booking(?:\/|$))[^/]+$/.test(pathnameWithoutLocale)) {
    return <ProductDetailSkeleton variant="transfer" />;
  }
  return <StorefrontPageSkeleton />;
}

export default async function PublicLayout({
  children,
}: {
  children: ReactNode;
}) {
  const [{ pathnameWithoutLocale }, typographyResult] = await Promise.all([
    getRequestLocale(),
    getCachedTypographySettings(),
  ]);
  const storefrontTypographyStyle = buildTypographyCssVars(
    typographyResult.settings.storefront,
  );

  return (
    <CartProvider>
      <StorefrontAuthProvider initialUser={null}>
        <SiteShell typographyStyle={storefrontTypographyStyle}>
          <Suspense
            fallback={
              <>
                <SiteHeader branding={DEFAULT_BRANDING} />
                <main className="flex-1">
                  {renderRouteFallbackSkeleton(pathnameWithoutLocale)}
                </main>
              </>
            }
          >
            <PublicStorefrontFrame>{children}</PublicStorefrontFrame>
          </Suspense>
        </SiteShell>
      </StorefrontAuthProvider>
    </CartProvider>
  );
}
