# NGK Tours CSS Architecture

## Two-Tier Architecture

### 1. Shared / Common CSS (`src/styles/common/`)
Reusable foundations, global layout chrome, UI primitives, and category-agnostic funnel templates:

- `tokens/variables.css` — Centralized `:root` design tokens
- `typography/typography.css` — Base `html`, `body`, link, and media defaults
- `layout/layout.css` — `@utility container`, `.hr-wrap`/`.hd-inner` max-width, scrollbar & overflow guards
- `header/header.css` — Global site header
- `footer/footer.css` — Global site footer
- `buttons/buttons.css` — Shared `.btn` and `.search-btn` primitives
- `forms/forms.css` — Form controls & search field-box primitives
- `forms/datepicker.css` — DatePicker & DateRangePicker
- `modals/modals.css` — Shared modal primitives
- `modals/find-booking-modal.css` — Find Booking modal sheet
- `cards/cards.css` — Shared `.fc` card base
- `cards/featured-section.css` — Shared `.fs-section` / `.fs-track` carousel shell
- `skeleton/skeleton.css` — Pure-CSS shimmer skeleton system
- `hub/category-hub.css` — Shared hub hero & popular carousel (`.hub-page`, `.tours-hub`, `.hotels-hub`, `.transfers-hub`)
- `search/category-search.css` — Shared search listing layout (`.search-page`, `.tours-search`, `.hotels-search`, `.transfers-search`)
- `filters/funnel-filters.css` — Shared listing filter sidebar blocks
- `gallery/masonry-gallery.css` — Shared masonry photo gallery & lightbox (`.tour-gallery*`)
- `detail/category-detail.css` — Shared detail page layout (`.detail-page`, `.tour-detail`, `.hotel-detail`, `.transfer-detail`)
- `price-cards/price-card.css` — Shared booking price card & detail sidebar CTA/cart-toast (`.price-card`, `.tour-price-card`, `.hotel-price-card`, `.transfer-price-card`, `.package-price-card`, `.stay-price-card`, `.car-price-card`, `.cta-dual-row`, `.cta-add-cart-btn`, `.cta-cart-toast`)
- `booking/booking-summary.css` — Shared booking/cart sidebar primitives (`.tb-aside-card`, `.tb-timer-*`, `.tb-summary-*`, `.tb-meta-box`, `.tb-line`, `.tb-promo*`)
- `booking/booking.css` — Shared booking page & checkout traveller form (`.booking-page`, `.tours-booking`, `.hotels-booking`, `.transfers-booking`)
- `invoice/invoice.css` — Shared invoice layout & print rules (`.invoice-page`, `.tours-invoice`, `.hotels-invoice`, `.transfers-invoice`)

### 2. Category-Specific CSS (`src/styles/categories/`)
Retains only genuine category-specific visual differences:

- `tours/` — `tour-card.css`, `tour-poster.css`, `tour-price-card.css` (mobile sticky bar + expandable sheet)
- `hotels/` — `hotel-single.css` (rooms, amenities, policies, hotel-specific detail layout)
- `transfers/` — `transfer-card.css` (`.tf-card*`)
- `packages/` — `package-card.css` (`.package-card-pro` slider card)
- `stays/` — `stay-card.css`
- `cars/` — `car-specific.css` (`.car-search-grid`, `.fc-car` carousel sizing, sticky price card override)
- `flights/` — `flight-card.css`
- `esim/` — `esim-card.css`
- `blog/` — `blog-post.css`, `blog-feature.css`

### 3. Page-Specific CSS (`src/styles/pages/`)
- `home/hero.css`, `home/mobile-apps.css`
- `cart/cart.css` (shared by `/cart`, `/checkout/*`, and `/invoice/[code]`)

## Next.js App Router Import Strategy

- **`src/app/globals.css`** (imported in `src/app/layout.tsx`) loads only truly global foundations, layout chrome, and common UI primitives (13 imports).
- **Per-route `page.tsx` imports** load only the exact funnel stage and category stylesheets needed for that route:
  - `src/app/page.tsx` — Home hero, mobile apps, and home-featured category cards
  - `src/app/{tours,NGK-hotels,packages,transfers}/page.tsx` — `category-hub.css` + category carousel card CSS
  - `src/app/{tours,NGK-hotels,packages,transfers}/search/page.tsx` — `category-search.css`, `funnel-filters.css` (+ `transfer-card.css` for transfers)
  - `src/app/{tours,NGK-hotels,packages,transfers}/[slug]/page.tsx` — `masonry-gallery.css`, `category-detail.css`, `price-card.css` + category detail CSS
  - `src/app/{tours,NGK-hotels,transfers}/booking/[sessionId]/page.tsx` — `booking-summary.css`, `booking.css`
  - `src/app/cart/page.tsx` & `src/app/checkout/layout.tsx` — `booking-summary.css`, `cart.css` (`booking.css` on `/checkout/travellers`)
  - `src/app/invoice/[code]/page.tsx` — `booking-summary.css`, `cart.css`
  - `src/app/invoice/{tours,NGK-hotels,transfers}/[code]/page.tsx` — `invoice.css`

## Adding a New Travel Category

New categories (e.g., Flights, Umrah, Activities) automatically inherit all funnel styling by using the generic base classes already included in the `:is(...)` selectors of `src/styles/common/`:
- `.hub-page`, `.hub-hero`, `.hub-hero-media`, `.hub-hero-overlay`, `.hub-hero-inner`
- `.search-page`, `.category-result-card`, `.category-result-main`, `.category-result-media`, `.category-result-body`, `.category-result-strip`
- `.detail-page`, `.price-card`, `.booking-page`, `.invoice-page`

Create a file under `src/styles/categories/<new-category>/` only for genuinely unique category styles, and import it in `src/app/<new-category>/layout.tsx`.
