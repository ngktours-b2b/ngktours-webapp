# NGK Tours (`ngk-web`) — Project Knowledge

> Keep this document updated whenever approved architectural decisions, routes, dependencies, or tooling change.

## 1. Project Purpose & Scope

NGK Tours (`ngktours.com`) is a multi-category travel discovery and booking web application. It provides category hubs, search & filtering, product detail pages, single-item booking flows, a unified multi-item shopping cart and checkout flow, and printable booking invoices.

## 2. Current Development Status (Frontend-Only)

- **Strictly frontend-only.** There is currently **no backend server, no database, no authentication system, and no live external APIs**.
- All catalog data lives in `src/data/mock/`.
- All cart, booking session, and confirmed booking persistence is simulated client-side via `window.localStorage` in `src/services/*/storage.ts`.
- Do not assume or invent backend endpoints, database schemas, auth guards, or live provider integrations.

### Approved Infrastructure Decisions (Decided, Not Yet Implemented)

- **Database & backend services**: Supabase (managed Postgres; Auth and Storage to be confirmed).
- **Hosting & CI/CD**: Vercel, with preview deployments per branch.
- **Source control**: Git, with the remote hosted on GitHub.
- **CMS**: Custom admin inside this Next.js app (`/admin`, role-protected), backed by Supabase, for catalog content.
- **Environment variables**: documented in `.env.example`. Real values live in `.env.local` (local) and the Vercel dashboard (preview and production). `SUPABASE_SERVICE_ROLE_KEY` is server-only and must never use a `NEXT_PUBLIC_` prefix.
- Until the cutover is approved, cart, checkout, and booking flows continue to use `localStorage`/`sessionStorage` as described above.

## 3. Technology Stack & Dependencies

Package name: `ngk-web` (`0.1.0`, private).

### Runtime Dependencies (`package.json`)
- `next`: `16.5.0` (App Router, Turbopack, `cacheComponents: true`, `partialPrefetching: true`)
- `react`: `19.3.0`
- `react-dom`: `19.3.0`

### Dev Dependencies (`package.json`)
- `typescript`: `^5` (`strict: true`, path alias `@/*` -> `./src/*`)
- `tailwindcss`: `^4`
- `@tailwindcss/turbopack`: `^4`
- `eslint`: `^9`
- `eslint-config-next`: `16.5.0` (`core-web-vitals` + `typescript` flat config)
- `@types/node`: `^20`
- `@types/react`: `^19`
- `@types/react-dom`: `^19`

### Fonts & Icons
- **Fonts**: `Inter` (`--font-inter`) and `IBM Plex Sans Arabic` (`--font-ibm-plex-arabic`) via `next/font/google` in `src/app/layout.tsx`.
- **Icons**: Google `Material Symbols Outlined` loaded via `<link>` in `src/app/layout.tsx` and rendered through `src/components/ui/MaterialIcon.tsx`.
- No third-party UI component or icon npm packages are installed.

## 4. Available Scripts & Commands

```bash
npm run dev      # Start Next.js development server (Turbopack)
npm run build    # Create production build (verifies types, bundling, cacheComponents)
npm run start    # Start production server from .next build
npm run lint     # Run ESLint (eslint.config.mjs)
```

## 5. Directory Structure

```text
.
├── .cursor/rules/          # Permanent Cursor project rules (.mdc)
├── public/                 # Static assets (brand/, hero/, featured/*)
├── scripts/                # One-off asset/CSS migration scripts (excluded from Tailwind)
├── html-template/          # Reference HTML templates (excluded from TS & Tailwind)
├── src/
│   ├── app/                # Next.js App Router pages, layouts, loading & not-found boundaries
│   ├── components/         # UI and domain components
│   │   ├── cart/           # CartProvider, CartPageClient
│   │   ├── checkout/       # CheckoutHero, CheckoutOrderSummary, Travellers/Payment clients, UnifiedInvoiceView
│   │   ├── home/           # Home hero, featured category carousels, home/search/* panels
│   │   ├── hotels/         # NGK Hotels funnel components
│   │   ├── layout/         # SiteShell, SiteHeader, SiteFooter, FindBookingModal
│   │   ├── packages/       # PackageCardPro, PackageBookingSidebar, PackagesPopularCarousel
│   │   ├── tours/          # Tours & shared product detail/gallery/timer/funnel components
│   │   ├── transfers/      # Transfers funnel components
│   │   └── ui/             # Shared primitives (DatePicker, DateRangePicker, Modal, Skeleton, PageSkeletons, MaterialIcon, CountryCodeSelect, NationalitySelect)
│   ├── data/mock/          # Static mock catalogs & home featured datasets
│   ├── lib/                # Pure utilities: brand.ts, use-is-client.ts, and per-domain paths/pricing/catalog-query/search-url/booking-store
│   ├── services/           # Client-side catalog/booking/checkout/storage service facades
│   ├── styles/             # Two-tier CSS architecture (see src/styles/ARCHITECTURE.md)
│   │   ├── common/         # Tokens, typography, layout chrome, UI primitives, generic funnel CSS
│   │   ├── categories/     # Category-specific visual overrides only
│   │   └── pages/          # Page-specific CSS (home/, cart/)
│   └── types/              # Domain TypeScript types (cart.ts, tours.ts, hotels.ts, transfers.ts)
├── next.config.ts
├── tsconfig.json
├── eslint.config.mjs
└── package.json
```

## 6. Application Routes & Categories

### Implemented Route Funnels
- **Home**: `/`
- **Tours**: `/tours`, `/tours/search`, `/tours/[slug]`, `/tours/booking/[sessionId]`
- **Packages**: `/packages`, `/packages/search`, `/packages/[slug]`
- **NGK Hotels**: `/NGK-hotels`, `/NGK-hotels/search`, `/NGK-hotels/[slug]`, `/NGK-hotels/booking/[sessionId]`
- **Transfers**: `/transfers`, `/transfers/search`, `/transfers/[slug]`, `/transfers/booking/[sessionId]`
- **Unified Cart & Checkout**: `/cart`, `/checkout/travellers`, `/checkout/payment`
- **Invoices**: `/invoice/[code]` (unified cart checkout), `/invoice/tours/[code]`, `/invoice/NGK-hotels/[code]`, `/invoice/transfers/[code]`

### Home-Only / Not Yet Routed Categories
Featured sections, home search panels, CSS card styles, and/or navigation links exist for **Stays, Cars, Flights, Umrah, eSIM, Cruises, Bus, Ferries, Rail, Visa, Blog, and Support/Legal pages**, but dedicated App Router pages under `src/app/` do **not** exist for them yet.

## 7. CSS Architecture Overview

Full reference: `src/styles/ARCHITECTURE.md`.

- **Tailwind CSS v4** is loaded in `src/app/globals.css` via `@import "tailwindcss";` and compiled through `@tailwindcss/turbopack` in `next.config.ts`.
- **`src/app/globals.css`** (imported once in `src/app/layout.tsx`) loads only design tokens, base typography, layout chrome, common UI primitives, and shared card/section shells.
- **Per-route CSS imports** in `page.tsx` / `layout.tsx` load only the funnel-stage (`src/styles/common/*`) and category-specific (`src/styles/categories/*`) stylesheets required for that route.
- `@source not "../../html-template";` and `@source not "../../scripts";` prevent Tailwind from scanning reference templates and scripts.

## 8. Important Existing Project Decisions

- **Next.js 16 Config (`next.config.ts`)**: `cacheComponents: true`, `partialPrefetching: true`, and `experimental.agentUpgrade: "security"` are enabled.
- **Instant Navigation Opt-Out**: Layouts wrapping interactive booking/invoice providers (`tours`, `packages`, `NGK-hotels`, `transfers`, `invoice`) export `export const instant = false;`.
- **Packages Share Tours Infrastructure**: Packages are modeled in `src/data/mock/tours/catalog.ts` with `kind: "package"` (vs `"tour"`), reuse `ToursBookingProvider`, `ProductDetailPageShell`, and `src/lib/tours/*` helpers, and cross-funnel slug requests automatically redirect to the canonical `/tours/[slug]` or `/packages/[slug]` URL.
- **Hotels Route Casing**: The hotels funnel uses `/NGK-hotels` (defined in `HOTELS_BASE` in `src/lib/hotels/paths.ts`). Always use path helpers from `src/lib/*/paths.ts` instead of hardcoding route strings.
- **Dual Booking Flows**: Direct per-category booking sessions (`src/lib/{tours,hotels,transfers}/booking-store.tsx`) coexist alongside the unified multi-item cart & checkout (`CartProvider` + `src/services/cart/`).
- **Hydration-Safe Client Gating**: Browser-only storage reads are gated with `useIsClient()` (`src/lib/use-is-client.ts`, backed by `useSyncExternalStore`) to prevent SSR/hydration mismatches.
- **Canonical Branding**: Brand name, domain, tagline, and SVG logo paths are centralized in `src/lib/brand.ts`.

## 9. Development Roadmap & Full-Stack Transition

### Current Phase: Frontend-Only (Active)
- Static mock catalogs (`src/data/mock/`) and `window.localStorage` (`src/services/*/storage.ts`) power all search, cart, booking session, and invoice flows.
- No backend server, database, authentication system, payment gateway, or live supplier integration exists yet.

### Planned Phase: Full-Stack Production (Not Yet Implemented)
The project will transition incrementally to a full-stack production architecture covering database persistence, backend APIs and server-side business logic, authentication/accounts, persistent cart and bookings, server-side pricing/availability validation, external supplier integrations, payment gateway integration, and admin management.

- Do **not** assume or invent the final database, backend framework, hosting provider, API structure, or authentication provider before it is explicitly chosen and documented.
- Do **not** imply that any planned backend feature already exists.

### Migration Rules & Discipline
- Treat mock catalogs and `localStorage`-based **business persistence** (cart items, booking sessions, confirmed bookings, promo state) as temporary development implementations to be progressively replaced by backend services and database persistence.
- **Distinguish business persistence from harmless UI preferences** (e.g., currency/language selection or local UI state); do not delete all browser storage indiscriminately.
- **Migrate incrementally** (category by category, feature by feature) without breaking existing frontend functionality, routes, or user workflows. Never remove working frontend flows before their backend replacement is ready.
- Update `AGENTS.md` whenever an approved backend module, data contract, or architectural decision is implemented.

## 10. Planned Backend Architecture, Data & Security Principles

- **Category autonomy + shared infrastructure**: Keep category-specific domain logic (Tours, Hotels, Transfers, Packages, and future categories) separate rather than forcing identical booking, pricing, or availability models, while sharing common infrastructure for authentication, database access, payments, and cross-cutting services.
- **Isolated supplier adapters**: Keep external supplier integrations behind dedicated service/adapter layers with explicit TypeScript contracts.
- **Server-side authority**: Server-side validation must be the single source of truth for prices, totals, availability, promo codes, bookings, and payment status. Never trust client-submitted pricing, availability, or payment state.
- **Storage security**: Do not introduce new `localStorage` persistence for critical business data, and never store sensitive business data, payment credentials, or authentication secrets/tokens in `localStorage`.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
