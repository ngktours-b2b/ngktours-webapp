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
- **Rate limiting (implemented with fallback)**: `enforceRateLimit` uses Upstash Redis when `UPSTASH_REDIS_*` is set; otherwise process-local memory (`src/lib/security/rate-limit.ts`). Auth may fall back to memory. **CMS media mutations** use `enforceMediaRateLimit` (`src/lib/media/rate-limit.ts`): distributed via Upstash; **fail-closed in production** when Upstash is missing or unavailable (no unprotected memory fallback). Local/dev/test may use memory. Required on Vercel for media.
- **CMS Branding (implemented)**: `/cmsadmin/dashboard/content/branding` → `cms_branding_settings`, R2 uploads under `branding/`, permission `cms.branding.manage`.
- **CMS Media + Cloudflare R2 (implemented)**: Gallery + storage settings; metadata in `cms_media_assets` / `cms_destinations` / `cms_media_storage_settings`; presigned uploads; magic-byte MIME checks (`src/lib/media/mime.ts`); stats via `admin_get_cms_media_library_stats` (DB aggregation, Phase 2). Permissions: `cms.media.manage`, `cms.branding.manage`. **No Supabase Storage for public/CMS media.**
- **CMS SMTP / Email (implemented)**: `/cmsadmin/dashboard/settings/smtp` (Templates / Routing / Providers). Categories assigned to Resend or Postmark; `sendEmail({ category, templateKey, variables })` in `src/lib/email/send-email.ts`. Catalog: `EMAIL_TEMPLATE_CATALOG` in `src/types/email-templates.ts`.
- **Email HTML sanitization (implemented)**: Server-only `sanitize-html@2.18.2` allowlist in `src/lib/email/sanitize-email-html.ts`, used by `renderEmailTemplate` / outbound send and CMS preview (`previewEmailTemplateAction`). Placeholders are escaped then sanitized; `contentAlreadyRendered` skips interpolation but always sanitizes HTML. NGK link/media origin checks remain after parse. Do not import `sanitize-html` into client components.
- **CMS Upstash Redis (implemented)**: `/cmsadmin/dashboard/settings/upstash` — env status + live REST connection test (PING + short write/read). Credentials stay in `UPSTASH_REDIS_*` only (no DB secrets). Permission: `cms.upstash.manage`.
- **B2B agent self-registration (implemented)**: Storefront `/login` registration with email OTP verification; agents start `invited` pending admin approval; approval/rejection emails via CMS templates.
- **Phase 2 performance (implemented in code; requires SQL patch apply)**: Media stats RPC, paginated users directory RPC, `pg_trgm` GIN indexes for media substring search, supporting directory/media indexes. Operator must apply `database-ngk-patch.sql` for live DB behavior.

### Not implemented / deferred

- Live booking inventory, payment gateway, refunds, supplier APIs.
- Server-persisted cart/checkout/bookings (still `localStorage`).
- Full TMS/ERP operational modules beyond auth + placeholders.
- Remaining CMS content modules (pages, navigation, SEO, blog).
- Full i18n framework (Arabic RTL fonts are loaded; translation routing/catalogs are **planned**, not shipped).
- Centralized multi-currency conversion / exchange-rate service (**planned**; header currency UI exists but inventory/payment currencies are not fully separated yet).
- Private customer document storage (passports/IDs) — must use a separate approved private provider when added; never public R2.
- Zod as a dependency — **not installed**; validation uses typed helpers in `src/lib/validation/*` (Zod may be adopted later with explicit approval).

### Approved infrastructure decisions

- **Database & Auth**: Supabase (managed Postgres + Auth).
- **Schema apply path (two files only)**:
  1. `database-ngk.sql` — full consolidated schema (new/empty DBs).
  2. `database-ngk-patch.sql` — latest incremental patch only (replace each change).
  Do **not** add new work under `supabase/migrations/` (legacy history only). Operator applies the patch in the Supabase SQL Editor. Never assume a patch is live without verification.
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
├── .cursor/rules/           # Always-on agent rules (.mdc)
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
- CMS: `/cmsadmin`, `/cmsadmin/dashboard`, users, rbac, branding, database, smtp, upstash, media-storage, media-gallery
- Storefront TMS: `/login`, `/myaccount`, `/dashboard` (placeholder), `/agent-dashboard` (placeholder)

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

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
