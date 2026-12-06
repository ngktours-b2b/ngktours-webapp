# NGK Tours (`ngk-web`) — Project Knowledge

> Keep this document updated whenever approved architectural decisions, routes, dependencies, or tooling change.

## 1. Project Purpose & Scope

NGK Tours (`ngktours.com`) is a multi-category travel discovery and booking web application. It provides category hubs, search & filtering, product detail pages, single-item booking flows, a unified multi-item shopping cart and checkout flow, and printable booking invoices.

## 2. Current Development Status (Incremental Full-Stack Transition — Phase 2)

- **Public storefront & commerce flows remain frontend-only**: All public catalogs (`src/data/mock/`) and cart, booking session, and confirmed booking persistence (`window.localStorage` in `src/services/*/storage.ts`) remain unchanged until their dedicated migration phases.
- **Supabase Auth, RBAC & Security Foundation (Implemented — Phases 1 & 2)**:
  - Database schema lives in the consolidated apply file `database-ngk.sql` (foundational tables `profiles`, `roles`, `permissions`, `role_permissions`, `user_roles`, `audit_logs`, plus CMS `cms_branding_settings`, `cms_destinations`, `cms_media_assets`, `cms_media_storage_settings`, helpers, RLS, RPCs, seeds). The latest incremental delta also lives in `database-ngk-patch.sql`.
  - Typed Supabase clients live in `src/lib/supabase/{client,server,admin,proxy}.ts` parameterized with `Database` (`src/types/database.types.ts`) and RBAC types (`src/types/rbac.ts`), with session refresh in `src/proxy.ts`.
  - Minimal Phase 2 staff bootstrap auth routes live at `/auth/callback`, `/admin/login`, and `/admin/reset-password` (using Server Actions and `createSupabaseServerClient()`).
  - Controlled local CLI scripts (`scripts/bootstrap-super-admin.ts` and `scripts/recover-super-admin.ts`) handle first Super Admin onboarding and break-glass recovery.
- **CMS Branding (Implemented — Phase 3 start)**: `/cmsadmin/dashboard/content/branding` manages brand identity, dual storefront header logos (`logo_header_overlay_path` for transparent hero overlay before scroll; `logo_header_path` for solid/scrolled header), footer/CMS logos (with sm/md/lg/free sizes), favicon/mark paths, support contacts, and social links. Persisted in `cms_branding_settings` with public-read RLS, `cms.branding.manage` permission, and `admin_update_cms_branding` RPC. **All branding logos/icons upload to Cloudflare R2** under `branding/` and are registered in `cms_media_assets` (Media Gallery category `branding`) via direct upload or `MediaPicker`. There is **no Supabase Storage** for branding or public CMS media. Storefront header/footer and CMS chrome resolve branding via `loadBrandingSettings()` with fallback to `src/lib/brand.ts` defaults.
- **CMS Media & Cloudflare R2 (Implemented — Phase 3)**: **Public/CMS media (branding, tours, hotels, transfers, packages, destinations, banners) uses Cloudflare R2 only** (`src/lib/media/*`) with server-only credentials, presigned browser uploads, and metadata in `cms_media_assets` / `cms_destinations` / `cms_media_storage_settings`. CMS routes: `/cmsadmin/dashboard/settings/media-storage`, `/cmsadmin/dashboard/settings/media-gallery`. Permissions: `cms.media.manage` (full gallery) and `cms.branding.manage` (branding category). Reusable picker: `src/components/cms/MediaPicker.tsx`. Do not use Supabase Storage for website or CMS media. Sensitive customer documents (passports/IDs), when added later, must use a separate approved **private** storage path — never public R2.
- **CMS SMTP / Email (Implemented — Phase 3)**: `/cmsadmin/dashboard/settings/smtp` is a tabbed workspace (**Templates**, **Routing**, **Providers**). Every travel email category is explicitly assigned to Resend or Postmark (no global default); optional auto-fallback uses the other provider on failure. Bulk “Assign all categories” is available per provider. Templates use a full-width Edit/Preview workspace with `{{variable}}` chips. Persisted in `cms_smtp_settings` + `cms_email_templates` with RLS and admin RPCs (`admin_update_cms_smtp_provider`, `admin_assign_all_cms_smtp_categories`, `admin_update_cms_smtp_category_routing`, `admin_upsert_cms_email_template`, `admin_reset_cms_email_template`, connection-test). Permission: `cms.smtp.manage`. Dispatcher: `sendEmail({ category, templateKey, variables, ... })` in `src/lib/email/send-email.ts`.
- **Deferred (Phase 3+)**: Remaining CMS content modules (pages, navigation, SEO, blog), full TMS/ERP/B2B schemas, payment gateway, and supplier APIs are not implemented yet. Do not invent unimplemented backend endpoints or business tables.

### Approved Infrastructure Decisions

- **Database & backend services**: Supabase (managed Postgres + Auth).
- **Database schema apply path (two files only)**: Always update **exactly these two** on DB changes:
  1. `database-ngk.sql` — full consolidated schema (complete source of truth for new/empty databases).
  2. `database-ngk-patch.sql` — small incremental patch for the **latest** feature add/change/remove only (replace contents each time).
  Do **not** create or maintain a third copy under `supabase/migrations/` for new work (older files there are legacy history only). For removals, include SQL that drops orphaned tables and related objects in both files. The operator applies `database-ngk-patch.sql` in the **Supabase SQL Editor** on existing databases. Use full `database-ngk.sql` only when bootstrapping a new empty database. Every task that changes the DB must notify in its final report that a schema update is required.
- **Hosting & CI/CD**: Vercel, with preview deployments per branch.
- **Source control**: Git, with the remote hosted on GitHub.
- **CMS**: Custom admin inside this Next.js app (`/admin`, role-protected), backed by Supabase, for catalog content.
- **Environment variables**: documented in `.env.example`. Real values live in `.env.local` (local) and the Vercel dashboard (preview and production). `SUPABASE_SERVICE_ROLE_KEY` and all `R2_*` credentials are server-only and must never use a `NEXT_PUBLIC_` prefix.
- **Public / CMS media storage**: Cloudflare R2 only (`ngk-media` bucket by default, public domain via `R2_PUBLIC_URL`). Includes branding logos/icons. Object keys are canonical; public URLs are derived by `src/lib/media/media-url.ts`. **Do not use Supabase Storage for media.**
- Until the storefront cutover is approved, public cart, checkout, and booking flows continue to use `localStorage`/`sessionStorage` as described above.

## 3. Technology Stack & Dependencies

Package name: `ngk-web` (`0.1.0`, private).

### Runtime Dependencies (`package.json`)
- `next`: `16.5.0` (App Router, Turbopack, `cacheComponents: true`, `partialPrefetching: true`)
- `react`: `19.3.0`
- `react-dom`: `19.3.0`
- `@supabase/supabase-js`: `^2.120.0`
- `@supabase/ssr`: `^0.12.7`
- `@aws-sdk/client-s3`: S3-compatible Cloudflare R2 client (server-only)
- `@aws-sdk/s3-request-presigner`: short-lived R2 upload URL generation (server-only)

### Dev Dependencies (`package.json`)
- `typescript`: `^5` (`strict: true`, path alias `@/*` -> `./src/*`)
- `tailwindcss`: `^4`
- `@tailwindcss/turbopack`: `^4`
- `eslint`: `^9`
- `eslint-config-next`: `16.5.0` (`core-web-vitals` + `typescript` flat config)
- `@types/node`: `^20`
- `@types/react`: `^19`
- `@types/react-dom`: `^19`
- `tsx`: exact pinned version (used for local CLI scripts via `node --env-file=.env.local --import tsx`)

### Fonts & Icons
- **Fonts**: `Inter` (`--font-inter`) and `IBM Plex Sans Arabic` (`--font-ibm-plex-arabic`) via `next/font/google` in `src/app/layout.tsx`.
- **Icons**: Google `Material Symbols Outlined` loaded via `<link>` in `src/app/layout.tsx` and rendered through `src/components/ui/MaterialIcon.tsx`.
- No third-party UI component or icon npm packages are installed.

## 4. Available Scripts & Commands

```bash
npm run dev                  # Start Next.js development server (Turbopack)
npm run build                # Create production build (verifies types, bundling, cacheComponents)
npm run start                # Start production server from .next build
npm run lint                 # Run ESLint (eslint.config.mjs)
npm run bootstrap:super-admin # Local CLI: bootstrap first Super Admin (requires env vars)
npm run recover:super-admin   # Local CLI: break-glass Super Admin recovery (--confirm-recovery)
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
- **Staff Bootstrap Auth (Phase 2)**: `/auth/callback`, `/admin/login`, `/admin/reset-password`
- **CMS Administration**: `/cmsadmin` (staff login), `/cmsadmin/dashboard` (protected CMS shell), `/cmsadmin/dashboard/users`, `/cmsadmin/dashboard/rbac`, `/cmsadmin/dashboard/content/branding`, `/cmsadmin/dashboard/settings/database`, `/cmsadmin/dashboard/settings/smtp`, `/cmsadmin/dashboard/settings/media-storage`, `/cmsadmin/dashboard/settings/media-gallery`
- **Storefront TMS Login (Phase 3)**: `/login` (TMS staff & B2B agent sign-in), `/myaccount` (signed-in profile), `/dashboard` (NGK staff dashboard placeholder), `/agent-dashboard` (B2B agent dashboard placeholder)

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
- **Canonical Branding**: Defaults live in `src/lib/brand.ts` (`DEFAULT_BRANDING`). Runtime storefront/CMS branding is loaded from `cms_branding_settings` via `src/lib/cms/branding.ts`, falling back to those defaults when the branding section of `database-ngk.sql` has not yet been applied in Supabase.
- **Database schema updates**: For any feature that needs new/changed/removed DB objects, update **only two files**: `database-ngk.sql` (full) and `database-ngk-patch.sql` (latest delta only). Do not add a matching `supabase/migrations/` file. Keep create/alter SQL idempotent, sync `src/types/database.types.ts`, and **always notify in the task result** that the operator must apply `database-ngk-patch.sql` in the Supabase SQL Editor. If a feature is removed, put guarded drops in those two schema files and remove matching TypeScript types/permissions.
- **CMS RBAC permission checkboxes (mandatory on every feature add/remove)**: Any new CMS/TMS/admin feature that is gated by access control **must** ship a corresponding permission so Super Admin / Admin can grant it to other roles from **CMS → Roles & RBAC** (`/cmsadmin/dashboard/rbac`, checkbox UI). Do not hardcode access only to Super Admin unless the feature is true system-break-glass governance. When adding a feature:
  1. Define a stable permission code (e.g. `cms.<feature>.manage`) with `module` + `portal` (`cms` or `tms`).
  2. Seed it in SQL (`INSERT INTO public.permissions ... ON CONFLICT`) in both schema files (`database-ngk.sql` + `database-ngk-patch.sql`), and map it at least to `super_admin` and usually `admin` (plus other default roles when appropriate) via `role_permissions`.
  3. Add the code to `PERMISSION_CODES` in `src/types/rbac.ts`.
  4. Enforce it on the feature’s routes, Server Actions, and nav items (same pattern as `cms.branding.manage` / `cms.media.manage`).
  5. Confirm it appears as a grantable checkbox under Roles & RBAC for that portal (permissions are loaded from the DB via `loadPortalRbacData()` — seeding is what makes the checkbox show up).
  When removing a feature: delete/retire the permission seed + role mappings in both schema files, remove it from `PERMISSION_CODES` and app guards/nav, and notify that the operator must apply `database-ngk-patch.sql`.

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
