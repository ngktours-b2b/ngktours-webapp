import { Skeleton, SkeletonRegion, SkeletonText } from "@/components/ui/Skeleton";

/* -------------------------------------------------------------------------- */
/* 1. Search Results Skeleton (Tours, Packages, Hotels, Transfers)            */
/* -------------------------------------------------------------------------- */

type SearchVariant = "tours" | "packages" | "hotels" | "transfers";

const SEARCH_WRAPPER: Record<SearchVariant, string> = {
  tours: "tours-search",
  packages: "tours-search",
  hotels: "hotels-search",
  transfers: "transfers-search",
};

const SEARCH_LABEL: Record<SearchVariant, string> = {
  tours: "Loading tour search results",
  packages: "Loading package search results",
  hotels: "Loading hotel search results",
  transfers: "Loading transfer search results",
};

export function SearchResultsSkeleton({ variant = "tours" }: { variant?: SearchVariant }) {
  return (
    <SkeletonRegion label={SEARCH_LABEL[variant]} className={`${SEARCH_WRAPPER[variant]} bg-[#f8fafc]`}>
      {/* Top Search Bar */}
      <div className="border-b border-slate-200 bg-white py-4">
        <div className="container">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-[1.4fr_1.4fr_1fr_1fr_140px]">
            <Skeleton className="h-[54px] w-full" rounded="xl" />
            <Skeleton className="h-[54px] w-full" rounded="xl" />
            <Skeleton className="h-[54px] w-full" rounded="xl" />
            <Skeleton className="h-[54px] w-full" rounded="xl" />
            <Skeleton className="h-[54px] w-full" rounded="xl" />
          </div>
        </div>
      </div>

      {/* Main Content: Sidebar + Results */}
      <div className="container py-6">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[270px_minmax(0,1fr)] items-start">
          {/* Filter Sidebar (Desktop) */}
          <aside className="hidden lg:flex flex-col gap-4">
            <div className="ngk-skeleton-card p-4 space-y-4">
              <Skeleton className="h-5 w-32" />
              <Skeleton className="h-2 w-full" rounded="full" />
              <div className="flex justify-between">
                <Skeleton className="h-3.5 w-14" />
                <Skeleton className="h-3.5 w-14" />
              </div>
            </div>
            {[0, 1, 2].map((group) => (
              <div key={group} className="ngk-skeleton-card p-4 space-y-3">
                <Skeleton className="h-4 w-28" />
                {[0, 1, 2, 3].map((row) => (
                  <div key={row} className="flex items-center gap-2.5">
                    <Skeleton className="h-4 w-4 shrink-0" rounded="sm" />
                    <Skeleton className="h-3.5 flex-1" />
                  </div>
                ))}
              </div>
            ))}
          </aside>

          {/* Results Column */}
          <div className="min-w-0 space-y-4">
            {/* Count + Sort Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <Skeleton className="h-5 w-44" />
              <div className="flex items-center gap-2">
                <Skeleton className="h-9 w-24 lg:hidden" rounded="lg" />
                <Skeleton className="h-9 w-40" rounded="lg" />
              </div>
            </div>

            {/* Horizontal Result Cards */}
            {[0, 1, 2, 3].map((card) => (
              <div
                key={card}
                className="ngk-skeleton-card overflow-hidden grid grid-cols-1 md:grid-cols-[260px_minmax(0,1fr)]"
              >
                <Skeleton className="h-48 md:h-full md:min-h-[210px] w-full" rounded="none" />
                <div className="p-4 sm:p-5 flex flex-col justify-between gap-4">
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-3">
                      <Skeleton className="h-3.5 w-32" />
                      <Skeleton className="h-6 w-16" rounded="full" />
                    </div>
                    <Skeleton className="h-5 w-3/4" />
                    <SkeletonText lines={2} widths={["96%", "72%"]} lineClassName="h-3.5" />
                    <div className="flex flex-wrap gap-2 pt-1">
                      <Skeleton className="h-6 w-24" rounded="full" />
                      <Skeleton className="h-6 w-28" rounded="full" />
                      <Skeleton className="h-6 w-20" rounded="full" />
                    </div>
                  </div>
                  <div className="flex items-end justify-between gap-4 pt-3 border-t border-slate-100">
                    <div className="space-y-1.5">
                      <Skeleton className="h-3 w-16" />
                      <Skeleton className="h-6 w-28" />
                    </div>
                    <Skeleton className="h-10 w-32" rounded="xl" />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </SkeletonRegion>
  );
}

/* -------------------------------------------------------------------------- */
/* 2. Product Detail Skeleton (Tour, Package, Hotel, Transfer)                */
/* -------------------------------------------------------------------------- */

type DetailVariant = "tour" | "package" | "hotel" | "transfer";

const DETAIL_WRAPPER: Record<DetailVariant, string> = {
  tour: "tour-detail",
  package: "tour-detail",
  hotel: "hotel-detail",
  transfer: "transfer-detail",
};

const DETAIL_LABEL: Record<DetailVariant, string> = {
  tour: "Loading tour details",
  package: "Loading package details",
  hotel: "Loading hotel details",
  transfer: "Loading transfer details",
};

export function ProductDetailSkeleton({ variant = "tour" }: { variant?: DetailVariant }) {
  return (
    <SkeletonRegion label={DETAIL_LABEL[variant]} className={DETAIL_WRAPPER[variant]}>
      <div className="container py-3 space-y-5">
        {/* Breadcrumb */}
        <div className="flex items-center gap-2">
          <Skeleton className="h-3.5 w-14" />
          <Skeleton className="h-3.5 w-16" />
          <Skeleton className="h-3.5 w-44" />
        </div>

        {/* Masonry Gallery Skeleton */}
        <div className="grid grid-cols-1 gap-2 md:grid-cols-4 md:h-[380px] lg:h-[430px] rounded-2xl overflow-hidden">
          <Skeleton className="aspect-[16/10] md:aspect-auto md:col-span-2 md:row-span-2 h-full w-full" rounded="none" />
          <Skeleton className="hidden md:block h-full w-full" rounded="none" />
          <Skeleton className="hidden md:block h-full w-full" rounded="none" />
          <Skeleton className="hidden md:block h-full w-full" rounded="none" />
          <Skeleton className="hidden md:block h-full w-full" rounded="none" />
        </div>

        {/* Hotel Modify Search Bar */}
        {variant === "hotel" ? (
          <div className="ngk-skeleton-card p-4 space-y-3">
            <div className="flex items-center justify-between">
              <Skeleton className="h-4 w-32" />
              <Skeleton className="h-3.5 w-40" />
            </div>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-[1.2fr_1.7fr_1.1fr_1fr_140px]">
              <Skeleton className="h-[52px] w-full" rounded="xl" />
              <Skeleton className="h-[52px] w-full" rounded="xl" />
              <Skeleton className="h-[52px] w-full" rounded="xl" />
              <Skeleton className="h-[52px] w-full" rounded="xl" />
              <Skeleton className="h-[52px] w-full" rounded="xl" />
            </div>
          </div>
        ) : null}

        {/* Two-Column Detail Layout */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_380px] items-start">
          {/* Left Main Content */}
          <div className="min-w-0 space-y-4">
            <div className="ngk-skeleton-card p-5 space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                <Skeleton className="h-5 w-24" rounded="full" />
                <Skeleton className="h-5 w-20" rounded="full" />
              </div>
              <Skeleton className="h-7 w-4/5" />
              <Skeleton className="h-4 w-56" />
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
                {[0, 1, 2, 3].map((i) => (
                  <Skeleton key={i} className="h-14 w-full" rounded="xl" />
                ))}
              </div>
            </div>

            <div className="ngk-skeleton-card p-5 space-y-3">
              <Skeleton className="h-5 w-36" />
              <SkeletonText lines={4} widths={["100%", "96%", "88%", "65%"]} />
            </div>

            <div className="ngk-skeleton-card p-5 space-y-3">
              <Skeleton className="h-5 w-44" />
              {[0, 1, 2].map((row) => (
                <div key={row} className="flex items-center justify-between gap-4 py-3 border-t border-slate-100">
                  <div className="space-y-2 flex-1">
                    <Skeleton className="h-4 w-48" />
                    <Skeleton className="h-3.5 w-64" />
                  </div>
                  <Skeleton className="h-9 w-28 shrink-0" rounded="lg" />
                </div>
              ))}
            </div>
          </div>

          {/* Right Sticky Booking Sidebar */}
          <aside className="ngk-skeleton-card p-5 space-y-4">
            <div className="flex items-baseline justify-between">
              <div className="space-y-1.5">
                <Skeleton className="h-3.5 w-20" />
                <Skeleton className="h-7 w-32" />
              </div>
              <Skeleton className="h-6 w-20" rounded="full" />
            </div>
            <Skeleton className="h-12 w-full" rounded="xl" />
            <Skeleton className="h-12 w-full" rounded="xl" />
            <div className="space-y-2 pt-2 border-t border-slate-100">
              <div className="flex justify-between">
                <Skeleton className="h-3.5 w-28" />
                <Skeleton className="h-3.5 w-16" />
              </div>
              <div className="flex justify-between">
                <Skeleton className="h-4 w-20" />
                <Skeleton className="h-5 w-24" />
              </div>
            </div>
            <Skeleton className="h-11 w-full" rounded="xl" />
            <Skeleton className="h-11 w-full" rounded="xl" />
          </aside>
        </div>
      </div>
    </SkeletonRegion>
  );
}

/* -------------------------------------------------------------------------- */
/* 3. Checkout Funnel Skeleton (Cart, Travellers, Payment, Legacy Booking)    */
/* -------------------------------------------------------------------------- */

type FunnelStep = "cart" | "travellers" | "payment";

const FUNNEL_LABEL: Record<FunnelStep, string> = {
  cart: "Loading your shopping cart",
  travellers: "Loading traveller information",
  payment: "Loading payment details",
};

function CompactHeroSkeleton() {
  return (
    <section className="cart-hero" aria-hidden="true">
      <div className="container cart-hero-inner">
        <div className="flex flex-wrap items-center gap-3 pb-3">
          {[0, 1, 2, 3].map((step) => (
            <Skeleton key={step} onDark className="h-6 w-24" rounded="full" />
          ))}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
          <div className="space-y-2">
            <Skeleton onDark className="h-7 w-52" />
            <Skeleton onDark className="h-4 w-72" />
          </div>
          <Skeleton onDark className="h-9 w-36" rounded="xl" />
        </div>
      </div>
    </section>
  );
}

export function CheckoutFunnelSkeleton({
  step = "cart",
  showHero = true,
}: {
  step?: FunnelStep;
  showHero?: boolean;
}) {
  return (
    <SkeletonRegion label={FUNNEL_LABEL[step]} className="cart-page">
      {showHero ? <CompactHeroSkeleton /> : null}

      <div className="container cart-body-wrap">
        <div className="cart-grid">
          {/* Left Column */}
          <div className="space-y-4">
            {step === "cart" ? (
              <div className="cart-card space-y-4">
                <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                  <Skeleton className="h-5 w-40" />
                  <Skeleton className="h-4 w-20" />
                </div>
                {[0, 1].map((item) => (
                  <div
                    key={item}
                    className="grid grid-cols-1 sm:grid-cols-[120px_minmax(0,1fr)] gap-4 p-3 rounded-xl border border-slate-200/80"
                  >
                    <Skeleton className="h-28 sm:h-24 w-full" rounded="xl" />
                    <div className="space-y-2.5">
                      <Skeleton className="h-4 w-3/4" />
                      <Skeleton className="h-3.5 w-1/2" />
                      <div className="flex items-center justify-between pt-2">
                        <Skeleton className="h-8 w-28" rounded="lg" />
                        <Skeleton className="h-5 w-24" />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ) : step === "travellers" ? (
              <>
                <div className="cart-card space-y-4">
                  <Skeleton className="h-5 w-44" />
                  <div className="grid grid-cols-1 md:grid-cols-[150px_minmax(0,1fr)_minmax(0,1fr)] gap-3">
                    <Skeleton className="h-11 w-full" rounded="lg" />
                    <Skeleton className="h-11 w-full" rounded="lg" />
                    <Skeleton className="h-11 w-full" rounded="lg" />
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-[150px_minmax(0,1fr)_minmax(0,1fr)] gap-3">
                    <Skeleton className="h-11 w-full" rounded="lg" />
                    <Skeleton className="h-11 w-full" rounded="lg" />
                    <Skeleton className="h-11 w-full" rounded="lg" />
                  </div>
                </div>
                <div className="cart-card space-y-4">
                  <Skeleton className="h-5 w-48" />
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <Skeleton className="h-11 w-full" rounded="lg" />
                    <Skeleton className="h-11 w-full" rounded="lg" />
                    <Skeleton className="h-11 w-full" rounded="lg" />
                  </div>
                </div>
              </>
            ) : (
              <div className="cart-card space-y-4">
                <Skeleton className="h-5 w-48" />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {[0, 1, 2, 3].map((m) => (
                    <Skeleton key={m} className="h-16 w-full" rounded="xl" />
                  ))}
                </div>
                <div className="space-y-3 pt-2">
                  <Skeleton className="h-11 w-full" rounded="lg" />
                  <div className="grid grid-cols-2 gap-3">
                    <Skeleton className="h-11 w-full" rounded="lg" />
                    <Skeleton className="h-11 w-full" rounded="lg" />
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Right Sticky Summary Column */}
          <aside className="space-y-4">
            <Skeleton className="h-12 w-full" rounded="xl" />
            <div className="cart-card space-y-3">
              <div className="flex items-center justify-between">
                <Skeleton className="h-4 w-32" />
                <Skeleton className="h-4 w-5" />
              </div>
            </div>
            <div className="cart-card space-y-3">
              <Skeleton className="h-5 w-32" />
              <div className="space-y-2.5 pt-1">
                <div className="flex justify-between">
                  <Skeleton className="h-3.5 w-24" />
                  <Skeleton className="h-3.5 w-20" />
                </div>
                <div className="flex justify-between">
                  <Skeleton className="h-3.5 w-20" />
                  <Skeleton className="h-3.5 w-16" />
                </div>
                <div className="flex justify-between pt-2 border-t border-slate-100">
                  <Skeleton className="h-5 w-16" />
                  <Skeleton className="h-6 w-28" />
                </div>
              </div>
              <Skeleton className="h-11 w-full mt-2" rounded="xl" />
            </div>
          </aside>
        </div>
      </div>
    </SkeletonRegion>
  );
}

/* -------------------------------------------------------------------------- */
/* 4. Invoice Skeleton (Unified & Legacy Category Invoices)                   */
/* -------------------------------------------------------------------------- */

export function InvoiceSkeleton({ showHero = true }: { showHero?: boolean }) {
  return (
    <SkeletonRegion label="Loading booking invoice" className="cart-page">
      {showHero ? <CompactHeroSkeleton /> : null}

      <div className="container cart-body-wrap" style={{ maxWidth: 960 }}>
        <div className="space-y-4">
          {/* Confirmation Banner */}
          <div className="cart-card flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <Skeleton className="h-12 w-12 shrink-0" rounded="full" />
              <div className="space-y-2">
                <Skeleton className="h-5 w-52" />
                <Skeleton className="h-3.5 w-64" />
              </div>
            </div>
            <div className="flex gap-2">
              <Skeleton className="h-9 w-28" rounded="lg" />
              <Skeleton className="h-9 w-32" rounded="lg" />
            </div>
          </div>

          {/* Booking Details Grid */}
          <div className="cart-card space-y-4">
            <Skeleton className="h-5 w-40" />
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {[0, 1, 2].map((col) => (
                <div key={col} className="space-y-2">
                  <Skeleton className="h-3 w-24" />
                  <Skeleton className="h-4 w-36" />
                </div>
              ))}
            </div>
          </div>

          {/* Itemized Lines + Totals */}
          <div className="cart-card space-y-4">
            <Skeleton className="h-5 w-36" />
            {[0, 1].map((row) => (
              <div key={row} className="flex items-center justify-between gap-4 py-3 border-t border-slate-100">
                <div className="flex items-center gap-3">
                  <Skeleton className="h-14 w-16 shrink-0" rounded="lg" />
                  <div className="space-y-2">
                    <Skeleton className="h-4 w-48" />
                    <Skeleton className="h-3.5 w-32" />
                  </div>
                </div>
                <Skeleton className="h-5 w-24 shrink-0" />
              </div>
            ))}
            <div className="flex justify-end pt-3 border-t border-slate-200">
              <div className="w-full max-w-xs space-y-2">
                <div className="flex justify-between">
                  <Skeleton className="h-3.5 w-20" />
                  <Skeleton className="h-3.5 w-24" />
                </div>
                <div className="flex justify-between">
                  <Skeleton className="h-5 w-24" />
                  <Skeleton className="h-6 w-28" />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </SkeletonRegion>
  );
}

/* -------------------------------------------------------------------------- */
/* 5. Category Hub Page Skeleton (Tours, Packages, Hotels, Transfers)         */
/* -------------------------------------------------------------------------- */

export function HubPageSkeleton({ label = "Loading page" }: { label?: string }) {
  return (
    <SkeletonRegion label={label} className="bg-white">
      {/* Hero Banner */}
      <div className="bg-slate-900/90 py-14 sm:py-20">
        <div className="container space-y-6">
          <div className="max-w-2xl space-y-3">
            <Skeleton onDark className="h-9 w-3/4" />
            <Skeleton onDark className="h-4 w-2/3" />
          </div>
          <div className="rounded-2xl bg-white p-4 grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-[1.4fr_1.4fr_1fr_140px]">
            <Skeleton className="h-[52px] w-full" rounded="xl" />
            <Skeleton className="h-[52px] w-full" rounded="xl" />
            <Skeleton className="h-[52px] w-full" rounded="xl" />
            <Skeleton className="h-[52px] w-full" rounded="xl" />
          </div>
        </div>
      </div>

      {/* Popular Carousel Section */}
      <div className="container py-10 space-y-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Skeleton className="h-10 w-10" rounded="xl" />
            <Skeleton className="h-6 w-48" />
          </div>
          <Skeleton className="h-5 w-20" />
        </div>
        <div className="flex gap-2">
          {[0, 1, 2, 3, 4].map((p) => (
            <Skeleton key={p} className="h-9 w-20" rounded="full" />
          ))}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {[0, 1, 2].map((card) => (
            <div key={card} className="ngk-skeleton-card overflow-hidden">
              <Skeleton className="h-56 w-full" rounded="none" />
              <div className="p-4 space-y-3">
                <Skeleton className="h-3.5 w-28" />
                <Skeleton className="h-5 w-4/5" />
                <SkeletonText lines={2} widths={["90%", "70%"]} />
                <div className="flex items-center justify-between pt-3 border-t border-slate-100">
                  <Skeleton className="h-6 w-24" />
                  <Skeleton className="h-9 w-28" rounded="lg" />
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </SkeletonRegion>
  );
}

/* -------------------------------------------------------------------------- */
/* 7. Storefront Initial Full-Page Reload Skeleton                            */
/* -------------------------------------------------------------------------- */

export function StorefrontPageSkeleton({
  label = "Loading storefront content",
}: {
  label?: string;
}) {
  return (
    <SkeletonRegion label={label} className="min-h-[calc(100vh-72px)] bg-[#f8fafc]">
      {/* Dark Hero / Page Banner — provides contrast under overlay headers on /, /tours, /transfers */}
      <div className="bg-gradient-to-b from-[#0b1b36] via-[#0f2447] to-[#132c54] pt-24 pb-12 sm:pt-28 sm:pb-16">
        <div className="container space-y-6">
          <div className="max-w-2xl space-y-3">
            <Skeleton onDark className="h-6 w-36" rounded="full" />
            <Skeleton onDark className="h-9 sm:h-11 w-4/5" />
            <Skeleton onDark className="h-4 w-2/3" />
          </div>
          <div className="rounded-2xl bg-white p-4 shadow-lg grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-[1.4fr_1.4fr_1fr_140px]">
            <Skeleton className="h-[52px] w-full" rounded="xl" />
            <Skeleton className="h-[52px] w-full" rounded="xl" />
            <Skeleton className="h-[52px] w-full" rounded="xl" />
            <Skeleton className="h-[52px] w-full" rounded="xl" />
          </div>
        </div>
      </div>

      {/* Primary Cards Section */}
      <div className="container py-10 sm:py-12 space-y-6">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Skeleton className="h-10 w-10 shrink-0" rounded="xl" />
            <div className="space-y-2">
              <Skeleton className="h-6 w-48 sm:w-64" />
              <Skeleton className="h-3.5 w-36 sm:w-52" />
            </div>
          </div>
          <Skeleton className="hidden sm:block h-9 w-24 shrink-0" rounded="lg" />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {[0, 1, 2].map((card) => (
            <div key={card} className="ngk-skeleton-card overflow-hidden">
              <Skeleton className="h-52 w-full" rounded="none" />
              <div className="p-4 sm:p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <Skeleton className="h-3.5 w-24" />
                  <Skeleton className="h-5 w-14" rounded="full" />
                </div>
                <Skeleton className="h-5 w-4/5" />
                <SkeletonText lines={2} widths={["92%", "68%"]} />
                <div className="flex items-center justify-between pt-3 border-t border-slate-100">
                  <Skeleton className="h-6 w-24" />
                  <Skeleton className="h-9 w-28" rounded="lg" />
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Secondary Highlights Band */}
      <div className="bg-white border-t border-slate-100 py-10 sm:py-12">
        <div className="container space-y-6">
          <div className="space-y-2">
            <Skeleton className="h-6 w-52" />
            <Skeleton className="h-3.5 w-72 max-w-full" />
          </div>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[0, 1, 2, 3].map((tile) => (
              <div key={tile} className="ngk-skeleton-card overflow-hidden">
                <Skeleton className="h-36 sm:h-44 w-full" rounded="none" />
                <div className="p-3.5 space-y-2">
                  <Skeleton className="h-4 w-3/4" />
                  <Skeleton className="h-3 w-1/2" />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </SkeletonRegion>
  );
}

/* -------------------------------------------------------------------------- */
/* 8. Dedicated Homepage Full-Page Reload Skeleton                            */
/* -------------------------------------------------------------------------- */

export function HomePageSkeleton({
  label = "Loading homepage",
}: {
  label?: string;
}) {
  return (
    <SkeletonRegion label={label} className="min-h-screen bg-[#f8fafc]">
      {/* 1. Full-bleed Hero Banner — matches .hr / .hr-wrap geometry across desktop (770px), tablet, and mobile (390px) */}
      <div className="bg-gradient-to-br from-[#120d26] via-[#211545] to-[#111833] pt-[calc(64px+clamp(20px,4vh,48px))] pb-7 sm:min-h-[640px] sm:pb-8 md:min-h-[770px] md:pt-[clamp(116px,16vh,160px)] md:pb-9">
        <div className="mx-auto w-full max-w-7xl px-4 sm:px-6">
          {/* Centered Headline, Subtitle & Trust Badges (.hr-head) */}
          <div className="mx-auto max-w-[820px] flex flex-col items-center text-center mb-[clamp(18px,3.4vh,32px)]">
            <Skeleton
              onDark
              className="h-[38px] w-[88%] max-w-[320px] sm:h-[44px] sm:max-w-[540px] md:h-[50px] md:max-w-[680px]"
              rounded="lg"
            />
            <Skeleton
              onDark
              className="mt-2 h-[38px] w-[72%] max-w-[260px] sm:hidden"
              rounded="lg"
            />
            <Skeleton
              onDark
              className="mt-2.5 h-[22px] w-[85%] max-w-[450px]"
              rounded="md"
            />
            <div className="mt-3.5 flex flex-wrap items-center justify-center gap-x-5 gap-y-2">
              <Skeleton onDark className="h-[22px] w-28" rounded="full" />
              <Skeleton onDark className="h-[22px] w-24" rounded="full" />
              <Skeleton onDark className="h-[22px] w-28" rounded="full" />
            </div>
          </div>

          {/* Mobile AI Trip Planner Pill (matches mobile hero above tabs) */}
          <div className="mb-4 sm:hidden">
            <Skeleton onDark className="h-12 w-full" rounded="full" />
          </div>

          {/* Search Tabs (.hr-tabs: 48px mobile / 54px tablet & desktop) + White Search Card (.hr-card) */}
          <div className="w-full">
            <div className="flex items-end justify-between gap-3 overflow-hidden">
              <div className="flex items-end gap-1.5 sm:gap-2">
                <Skeleton
                  onDark
                  className="h-12 sm:h-[54px] w-20 sm:w-24 rounded-t-xl rounded-b-none shrink-0"
                  rounded="none"
                />
                <Skeleton
                  onDark
                  className="h-12 sm:h-[54px] w-20 sm:w-22 rounded-t-xl rounded-b-none shrink-0"
                  rounded="none"
                />
                <div className="h-12 sm:h-[54px] w-24 sm:w-26 rounded-t-xl bg-white px-3 flex items-center justify-center shrink-0">
                  <Skeleton className="h-4 w-14" rounded="md" />
                </div>
                <Skeleton
                  onDark
                  className="h-12 sm:h-[54px] w-22 sm:w-26 rounded-t-xl rounded-b-none shrink-0"
                  rounded="none"
                />
                <Skeleton
                  onDark
                  className="hidden md:block h-[54px] w-22 rounded-t-xl rounded-b-none shrink-0"
                  rounded="none"
                />
                <Skeleton
                  onDark
                  className="hidden md:block h-[54px] w-24 rounded-t-xl rounded-b-none shrink-0"
                  rounded="none"
                />
                <Skeleton
                  onDark
                  className="hidden lg:block h-[54px] w-20 rounded-t-xl rounded-b-none shrink-0"
                  rounded="none"
                />
                <Skeleton
                  onDark
                  className="hidden lg:block h-[54px] w-24 rounded-t-xl rounded-b-none shrink-0"
                  rounded="none"
                />
              </div>
              <Skeleton
                onDark
                className="hidden lg:block h-11 w-40 mb-1.5 shrink-0"
                rounded="full"
              />
            </div>

            {/* White Search Panel (.hr-card: ~115px desktop / ~331px tablet / ~468px mobile) */}
            <div className="rounded-2xl rounded-tl-none sm:rounded-tl-2xl bg-white p-4 sm:p-5 lg:p-6 shadow-xl grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-[1.3fr_1fr_1fr_1fr_1fr_140px]">
              <Skeleton className="h-[64px] lg:h-[66px] w-full" rounded="xl" />
              <Skeleton className="h-[64px] lg:h-[66px] w-full" rounded="xl" />
              <Skeleton className="h-[64px] lg:h-[66px] w-full" rounded="xl" />
              <Skeleton className="h-[64px] lg:h-[66px] w-full" rounded="xl" />
              <Skeleton className="h-[64px] lg:h-[66px] w-full" rounded="xl" />
              <Skeleton className="h-[56px] lg:h-[66px] w-full" rounded="xl" />
            </div>
          </div>

          {/* Quick-Links Pill Bar */}
          <div className="mt-6 flex justify-center">
            <div className="inline-flex items-center gap-4 sm:gap-7 rounded-full bg-white/90 px-6 sm:px-8 py-3 shadow-sm">
              <Skeleton className="h-4 w-14" rounded="full" />
              <Skeleton className="h-4 w-12" rounded="full" />
              <Skeleton className="h-4 w-12" rounded="full" />
              <Skeleton className="h-4 w-16" rounded="full" />
            </div>
          </div>
        </div>
      </div>

      {/* 2. Featured Tours Section */}
      <div className="container py-10 sm:py-12 space-y-6">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Skeleton className="h-10 w-10 shrink-0" rounded="xl" />
            <div className="space-y-2">
              <Skeleton className="h-6 w-44 sm:w-56" />
              <Skeleton className="h-3.5 w-36 sm:w-52" />
            </div>
          </div>
          <Skeleton className="hidden sm:block h-9 w-24 shrink-0" rounded="lg" />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {[0, 1, 2].map((card) => (
            <div key={card} className="ngk-skeleton-card overflow-hidden">
              <Skeleton className="h-52 w-full" rounded="none" />
              <div className="p-4 sm:p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <Skeleton className="h-3.5 w-28" />
                  <Skeleton className="h-5 w-14" rounded="full" />
                </div>
                <Skeleton className="h-5 w-4/5" />
                <SkeletonText lines={2} widths={["92%", "68%"]} />
                <div className="flex items-center justify-between pt-3 border-t border-slate-100">
                  <Skeleton className="h-6 w-24" />
                  <Skeleton className="h-9 w-28" rounded="lg" />
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* 3. Featured Packages Section */}
      <div className="bg-white border-t border-slate-100 py-10 sm:py-12">
        <div className="container space-y-6">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <Skeleton className="h-10 w-10 shrink-0" rounded="xl" />
              <div className="space-y-2">
                <Skeleton className="h-6 w-48 sm:w-60" />
                <Skeleton className="h-3.5 w-40 sm:w-56" />
              </div>
            </div>
            <Skeleton className="hidden sm:block h-9 w-24 shrink-0" rounded="lg" />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {[0, 1, 2].map((card) => (
              <div key={card} className="ngk-skeleton-card overflow-hidden">
                <Skeleton className="h-52 w-full" rounded="none" />
                <div className="p-4 sm:p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <Skeleton className="h-3.5 w-24" />
                    <Skeleton className="h-5 w-16" rounded="full" />
                  </div>
                  <Skeleton className="h-5 w-3/4" />
                  <SkeletonText lines={2} widths={["88%", "64%"]} />
                  <div className="flex items-center justify-between pt-3 border-t border-slate-100">
                    <Skeleton className="h-6 w-24" />
                    <Skeleton className="h-9 w-28" rounded="lg" />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* 4. Additional Featured Services Band (Cars / Flights / Stays) */}
      <div className="bg-[#f8fafc] border-t border-slate-100 py-10 sm:py-12">
        <div className="container space-y-6">
          <div className="space-y-2">
            <Skeleton className="h-6 w-52" />
            <Skeleton className="h-3.5 w-64 max-w-full" />
          </div>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[0, 1, 2, 3].map((tile) => (
              <div key={tile} className="ngk-skeleton-card overflow-hidden">
                <Skeleton className="h-36 sm:h-44 w-full" rounded="none" />
                <div className="p-3.5 space-y-2">
                  <Skeleton className="h-4 w-3/4" />
                  <Skeleton className="h-3 w-1/2" />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </SkeletonRegion>
  );
}

/* -------------------------------------------------------------------------- */
/* 6. Find Booking Modal Skeleton                                             */
/* -------------------------------------------------------------------------- */

export function FindBookingModalSkeleton() {
  return (
    <SkeletonRegion label="Searching your booking" className="space-y-4">
      <div className="rounded-xl border border-slate-200 bg-[#f8fafc] p-4 space-y-3">
        <Skeleton className="h-3 w-16" />
        <Skeleton className="h-5 w-36" />
        <Skeleton className="h-3.5 w-48" />
        <div className="pt-1">
          <Skeleton className="h-4 w-40" />
        </div>
      </div>
      <Skeleton className="h-11 w-full" rounded="xl" />
    </SkeletonRegion>
  );
}
