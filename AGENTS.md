# NGK Tours (`ngk-web`) — Project Knowledge

> Keep this document updated whenever approved architectural decisions, routes, dependencies, or tooling change.

## 1. Project Purpose & Scope

NGK Tours (`ngktours.com`) is a multi-category travel discovery and booking web application. It provides category hubs, search & filtering, product detail pages, single-item booking flows, a unified multi-item shopping cart and checkout flow, and printable booking invoices.

Alongside the public storefront, the same Next.js app hosts:

- **CMS** (`/cmsadmin`) — platform content, branding, media, SMTP, users, and RBAC.
- **Storefront TMS login** (`/login`) — TMS staff and B2B agents (dashboards are mostly placeholders).
- **Staff bootstrap auth** (`/admin/login`, `/auth/callback`) — Super Admin / staff recovery paths.

## 2. Current Development Status (Incremental Full-Stack Transition)

### Implemented today

- **Public storefront commerce remains frontend-only**: Catalogs live in `src/data/mock/`. Cart, booking sessions, and confirmed bookings persist in `window.localStorage` / `sessionStorage` (`src/services/*/storage.ts`) until dedicated migration phases.
- **Supabase Auth + PostgreSQL + RLS + RBAC (implemented)**:
  - Schema source of truth: `database-ngk.sql` (full). Latest operator delta: `database-ngk-patch.sql`.
  - Typed clients: `src/lib/supabase/{client,server,admin,proxy}.ts` with `Database` (`src/types/database.types.ts`) and RBAC types (`src/types/rbac.ts`). Session refresh: `src/proxy.ts`.
  - Staff bootstrap: `/auth/callback`, `/admin/login`, `/admin/reset-password`.
  - CLI: `scripts/bootstrap-super-admin.ts`, `scripts/recover-super-admin.ts`.
- **CMS Users & RBAC (implemented)**: `/cmsadmin/dashboard/users`, `/cmsadmin/dashboard/rbac` (CMS + TMS portals). Permission-gated routes/actions. Users directory uses server-side pagination via `admin_list_portal_users` (Phase 2 performance).
- **Login MFA — email OTP (implemented)**: Staff/agent password login can require a one-time email code (`src/lib/auth/login-mfa*`, CMS profile flags `mfa_enabled` / `mfa_bypass`). **TOTP / WebAuthn are not implemented.**
- **Rate limiting (implemented with fallback)**: `enforceRateLimit` uses Upstash Redis when `UPSTASH_REDIS_*` is set; otherwise process-local memory (`src/lib/security/rate-limit.ts`). Auth may fall back to memory. **CMS media mutations** use `enforceMediaRateLimit` (`src/lib/media/rate-limit.ts`): distributed via Upstash; **fail-closed in production** when Upstash is missing or unavailable (no unprotected memory fallback). Local/dev/test may use memory. Required on Vercel for media. SMTP connection tests still use in-memory `consumeRateLimit` (incomplete vs the media standard).
- **CMS media audit trigger (implemented in schema files; requires patch apply)**: `cms_media_assets` INSERT/UPDATE/DELETE write `audit_logs` in the same transaction via `cms_media_assets_audit_changes`. Client RPC `admin_write_cms_media_audit_log` is removed.
- **CMS media connection-test recording (implemented in schema files; requires patch apply)**: `admin_record_cms_media_connection_test(uuid, text)` is `service_role` EXECUTE only, validates the actor, allowlists classifications, and writes fixed messages. The Server Action authorizes first, then uses the admin client. Recording failure is fail-closed.
- **CMS media storage settings grants (implemented in schema files; live after patch apply)**: `authenticated` has `SELECT` and no table `UPDATE` on `cms_media_storage_settings`. Saves use `admin_update_cms_media_storage_settings`. `service_role` still has table `UPDATE`.
- **CMS Branding (implemented)**: `/cmsadmin/dashboard/content/branding` → `cms_branding_settings`, R2 uploads under `branding/`, permission `cms.branding.manage`.
- **CMS Media + Cloudflare R2 (implemented)**: Gallery + storage settings; metadata in `cms_media_assets` / `cms_destinations` / `cms_media_storage_settings`; presigned uploads; magic-byte MIME checks (`src/lib/media/mime.ts`); stats via `admin_get_cms_media_library_stats` (DB aggregation, Phase 2). Permissions: `cms.media.manage`, `cms.branding.manage`. **No Supabase Storage for public/CMS media.**
- **CMS SMTP / Email (implemented)**: `/cmsadmin/dashboard/settings/smtp` (Templates / Routing / Providers). Categories assigned to Resend or Postmark; `sendEmail({ category, templateKey, variables })` in `src/lib/email/send-email.ts`. Catalog: `EMAIL_TEMPLATE_CATALOG` in `src/types/email-templates.ts`.
- **Email HTML sanitization (implemented)**: Server-only `sanitize-html@2.18.2` allowlist in `src/lib/email/sanitize-email-html.ts`, used by `renderEmailTemplate` / outbound send and CMS preview (`previewEmailTemplateAction`). Placeholders are escaped then sanitized; `contentAlreadyRendered` skips interpolation but always sanitizes HTML. NGK link/media origin checks remain after parse. Do not import `sanitize-html` into client components.
- **CMS Upstash Redis (implemented)**: `/cmsadmin/dashboard/settings/upstash` — env status + live REST connection test (PING + short write/read). Credentials stay in `UPSTASH_REDIS_*` only (no DB secrets). Permission: `cms.upstash.manage`.
- **B2B agent self-registration (implemented)**: Storefront `/login` registration with email OTP verification; agents start `invited` pending admin approval; approval/rejection emails via CMS templates.
- **CMS Pages template editor (implemented in code; requires SQL patch apply)**: `/cmsadmin/dashboard/content/pages` — multi-page section composer with typed template registry, draft/published JSONB layouts on `cms_pages`, Save Draft / Publish RPCs, live preview. Storefront `/`, `/destinations`, and `/destinations/[slug]` render published sections via `PageSectionsRenderer`. Permission: `cms.pages.manage`. Not Elementor / freeform.
- **Phase 2 performance (implemented in code; requires SQL patch apply)**: Media stats RPC, paginated users directory RPC, `pg_trgm` GIN indexes for media substring search, supporting directory/media indexes. Operator must apply `database-ngk-patch.sql` for live DB behavior.
- **Languages & Currencies foundation (implemented in code; requires SQL patch apply)**: CMS Settings → Languages & Currencies (`cms.locales.manage`), `cms_languages` / `cms_currencies` / `cms_exchange_rates` with exactly-one default/base, optional locale URL prefixes (default English unprefixed; unprefixed paths always English), storefront header prefs from DB, precise FX helpers without invented non-USD seeds, `LanguageTabs` + translation map helpers for future one-record multilingual CMS editing, and B2B price ACL via `canViewStorefrontPrices` (cart/checkout/booking gated; featured cards use public vs priced client-bundle split).
- **CMS Search Filters (implemented in code; requires SQL patch apply)**: CMS Settings → Search Filters (`cms.search_filters.manage`) — allowlisted hero tabs + per-service field registries (not a freeform builder). Singleton `cms_search_filter_settings` with draft/published JSONB, optimistic concurrency via `draft_version`, validating Save Draft / Publish RPCs, icon allowlist, option-list validation, and field visibility capabilities (`always_visible` / `required_hideable` / `optional`). Storefront reads **published only** via `public_get_published_search_filter_settings`. Home hero tabs + Tours/Packages hero fields and results filters are wired; other service panels still use coded UIs with CMS tab chrome.
- **CMS Global Items — Countries (implemented in code; requires SQL patch apply)**: `/cmsadmin/dashboard/global-items/countries` (`cms.global_items.manage`) — centralized master data for ISO 3166-1 countries (`public.cms_global_countries`, 249-country seed, `SELECT`-only client table grants, audited `SECURITY DEFINER` RPCs for list/upsert/toggle/reorder). Same-origin MIT-licensed 4:3 SVG flags vendored in `public/flags/4x3/` (`CountryFlag` with deterministic code-badge fallback), reusable searchable `CountrySelect`, cached `loadEnabledGlobalCountries()` wired into `GlobalCountriesProvider` (`src/app/(public)/layout.tsx`), and storefront/CMS consumers (`CheckoutTravellersClient`, `UnifiedInvoiceView`, `HotelSearchForm`, `StaySearchPanel`, `DestinationsManagementClient`, deprecated `NationalitySelect` wrapper) migrated with backward-compatible legacy full-name resolution.
- **Storefront price ACL (tours-first)**: Anonymous / non-approved users do not receive priced **tour** featured-card props, do not see currency switching, and are redirected from cart/checkout/booking. Tour detail booking sidebars require price access; tour search strips prices server-side. Packages / hotels / transfers price ACL is deferred.

### Not implemented / deferred

- Live booking inventory, payment gateway, refunds, supplier APIs.
- Server-persisted cart/checkout/bookings (still `localStorage`).
- Full TMS/ERP operational modules beyond auth + placeholders.
- Remaining CMS content modules (navigation, SEO, blog).
- Full UI message catalogs / locale routing beyond optional path prefixes and `html lang`/`dir` (Arabic RTL fonts are loaded; translation catalogs remain **planned**).
- External FX provider sync / payment settlement FX (**planned**; CMS stores manual rates; conversion helpers refuse missing/stale rates).
- Private customer document storage (passports/IDs) — must use a separate approved private provider when added; never public R2.
- Zod as a dependency — **not installed**; validation uses typed helpers in `src/lib/validation/*` (Zod may be adopted later with explicit approval).
- Per-language duplicate service records — **forbidden**; future Tours/Hotels/etc. CMS modules must use one service row + language tabs / `translations` JSONB.

### Approved infrastructure decisions

- **Database & Auth**: Supabase (managed Postgres + Auth).
- **Schema apply path (two files only)**:
  1. `database-ngk.sql` — full consolidated schema (new/empty DBs).
  2. `database-ngk-patch.sql` — live operator apply file. Keep it idempotent. The current file is cumulative (destinations RLS, SMTP hardening, media audit trigger, connection-test RPC, storage-settings grants, CMS pages template editor, languages/currencies/FX, CMS Search Filters draft/publish, CMS Global Items Countries). When adding a correction, append/retain still-required sections; do not drop them unless the new patch fully restates them.
  Do **not** add new work under `supabase/migrations/` (legacy history only). Operator applies the patch in the Supabase SQL Editor. Never assume a patch is live without verification. Update the patch header when contents change.
- **Hosting**: Vercel (preview per branch).
- **Source control**: Git + GitHub.
- **CMS**: Custom admin in this Next.js app (`/cmsadmin`, RBAC-protected).
- **Public/CMS media**: Cloudflare R2 only (`R2_*` server-only; public URLs via `src/lib/media/media-url.ts`).
- **Rate limiting**: Upstash Redis when configured.
- **Env docs**: `.env.example`. Secrets never use `NEXT_PUBLIC_` (`SUPABASE_SERVICE_ROLE_KEY`, `R2_*`, `UPSTASH_*`, SMTP keys).

## 3. Technology Stack & Dependencies

Package name: `ngk-web` (`0.1.0`, private).

### Runtime
- `next` `16.5.0` (App Router, Turbopack, `cacheComponents`, `partialPrefetching`)
- `react` / `react-dom` `19.3.0`
- `@supabase/supabase-js` `^2.120.0`, `@supabase/ssr` `^0.12.7`
- `@aws-sdk/client-s3`, `@aws-sdk/s3-request-presigner` (R2, server-only)
- `@upstash/redis`, `@upstash/ratelimit` (optional distributed rate limits)

### Dev
- `typescript` `^5` (`strict: true`, `@/*` → `./src/*`)
- `tailwindcss` `^4`, `@tailwindcss/turbopack` `^4`
- `eslint` `^9`, `eslint-config-next` `16.5.0`
- `tsx` `4.23.15`, `pg` (optional local schema apply)

### Fonts & icons
- Inter + IBM Plex Sans Arabic via `next/font/google`.
- Material Symbols Outlined via `MaterialIcon`.

## 4. Available Scripts

```bash
npm run dev                   # Next.js dev (Turbopack)
npm run build                 # Production build
npm run start                 # Serve production build
npm run lint                  # ESLint
npm test                      # Node test runner (src/**/*.test.ts)
npm run bootstrap:super-admin # First Super Admin
npm run recover:super-admin   # Break-glass Super Admin (--confirm-recovery)
npm run seed:cms-admin        # Seed CMS admin helper
npm run db:apply-schema       # Optional local apply via SUPABASE_DB_URL
```

## 5. Directory Structure (high level)

```text
.
├── .cursor/rules/           # Always-on agent rules (.mdc), including security-standards.mdc
├── public/                  # Static assets (brand/, hero/, featured/*)
├── scripts/                 # CLI / migration helpers
├── refrence-template/       # PROTECTED visual/CMS reference — do not modify or delete
├── database-ngk.sql         # Full schema
├── database-ngk-patch.sql   # Latest incremental patch
├── src/
│   ├── app/                 # App Router
│   ├── components/          # UI + domain + cms/
│   ├── data/mock/           # Storefront mock catalogs
│   ├── lib/                 # Auth, CMS, media, email, security, domain helpers
│   ├── services/            # Client catalog/booking/cart storage facades
│   ├── styles/              # Two-tier CSS (see src/styles/ARCHITECTURE.md)
│   └── types/               # Domain + database + RBAC + media + SMTP types
├── next.config.ts
├── tsconfig.json
├── eslint.config.mjs
└── package.json
```

**Protected reference material**: Do not modify or delete anything inside `refrence-template/`. It is design/reference only.

## 6. Application Routes

### Storefront funnels (mock-backed)
- Home `/`
- Tours, Packages, NGK Hotels (`/NGK-hotels`), Transfers — hub → search → detail → booking session
- Cart `/cart`, checkout `/checkout/travellers` → `/checkout/payment`
- Invoices `/invoice/[code]`, `/invoice/{tours|NGK-hotels|transfers}/[code]`

### Auth & portals
- Staff bootstrap: `/auth/callback`, `/admin/login`, `/admin/reset-password`
- CMS: `/cmsadmin`, `/cmsadmin/dashboard`, users, rbac, branding, destinations, pages (section editor), global-items/countries, database, smtp, upstash, locales, search-filters, media-storage, media-gallery
- Storefront TMS: `/login`, `/myaccount`, `/dashboard` (placeholder), `/agent-dashboard` (placeholder)
- Destinations: `/destinations`, `/destinations/[slug]` (CMS page layouts + `cms_destinations` detail context)

### Not yet routed
Stays, Cars, Flights, Umrah, eSIM, Cruises, Bus, Ferries, Rail, Visa, Blog, Support/Legal — home/nav/CSS may exist; dedicated `src/app/` pages do not.

## 7. CSS Architecture

See `src/styles/ARCHITECTURE.md`. Tailwind v4 via `globals.css`; funnel/category CSS imported per route. Shared funnel classes: `.hub-page`, `.search-page`, `.detail-page`, `.price-card`, `.booking-page`, `.invoice-page`.

## 8. Important Project Decisions

- **Next.js 16**: `cacheComponents`, `partialPrefetching`, `experimental.agentUpgrade: "security"`.
- **`export const instant = false`** on interactive booking/invoice provider layouts.
- Packages reuse tours infrastructure (`kind: "package"`).
- Hotels path casing: `/NGK-hotels` via `src/lib/hotels/paths.ts`.
- Dual booking flows: per-category sessions + unified cart.
- Hydration-safe storage: `useIsClient()`.
- Branding defaults: `src/lib/brand.ts`; runtime from `cms_branding_settings`.
- **RBAC permission checkboxes** mandatory for every CMS/TMS feature add/remove (seed SQL + `PERMISSION_CODES` + enforce + patch apply).
- **Email templates** mandatory for every outbound email feature (catalog + `sendEmail` + optional `cms_email_templates` seed).
- **DB performance conventions (Phase 2)**: aggregate stats in Postgres; paginate large CMS directories; index from real query patterns; use `pg_trgm` only for justified substring search.
- **Input validation**: use existing `src/lib/validation/*` helpers (and/or Zod only after package approval). Never trust client prices/status for future payments.
- **CSP (Phase 4.1)**: Per-request nonce CSP is set in `src/proxy.ts` via `src/lib/security/csp.ts` (`script-src` nonce + `strict-dynamic`; production omits `unsafe-eval` / script `unsafe-inline`). Root layout uses `export const instant = false` + `await connection()` so Next.js can stamp the nonce (trades full static-shell caching for strict script CSP). `style-src` keeps `'unsafe-inline'` for React inline styles. Other security headers stay in `next.config.ts`.
- **Security standards for future work**: follow `.cursor/rules/security-standards.mdc` (always applied). It is based on current code, not planned modules. Service-role client use is limited to the authorized server paths listed there. Proxy CMS cookie checks are not authorization.

## 9. Roadmap — clear split

### Still frontend-only (storefront commerce)
Mock catalogs + browser storage for cart/booking/invoice until cutover.

### Platform already full-stack (CMS / auth / media / email)
Supabase + R2 + SMTP are live application paths. Do not claim “no database or auth exists.”

### Planned production capabilities
Server-side booking/inventory, payment gateway, supplier adapters, persistent cart, full TMS/ERP, partner APIs, complete i18n + multi-currency conversion, private document storage.

Migration rule: never remove a working frontend flow before its backend replacement is ready. Update this file when modules land.

## 10. Planned Backend Principles (future booking/payment)

- Category autonomy + shared auth/DB/payments infrastructure.
- Isolated supplier adapters; server is source of truth for money and availability.
- Transactions, idempotency keys, price snapshots, explicit state machines — see `.cursor/rules/database-standards.mdc`.
- Never treat a browser success toast as payment proof.

## 11. Security documentation map

- `.cursor/rules/security-standards.mdc` — mandatory implemented security rules for Cursor sessions.
- `.cursor/rules/development-standards.mdc` — application quality, authz, media, email, testing.
- `.cursor/rules/database-standards.mdc` — schema files, RLS, grants, SECURITY DEFINER, audit, patch apply.
- `.cursor/rules/project-architecture.mdc` — implemented vs planned architecture.

Do not treat planned items in those files as shipped. Live database security still depends on the operator applying `database-ngk-patch.sql`.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
