/**
 * One-shot CSS architecture migration.
 * Splits dump styles into global / shared / categories / pages layers.
 * Preserves rule text exactly (visual parity).
 */
import fs from "fs";
import path from "path";

const ROOT = process.cwd();
const STYLES = path.join(ROOT, "src", "styles");

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function writeFile(filePath, content) {
  ensureDir(path.dirname(filePath));
  const header = `/* Auto-organized CSS architecture — do not redesign; move-only split */\n`;
  fs.writeFileSync(filePath, header + content.trim() + "\n", "utf8");
}

function copyFile(from, to) {
  ensureDir(path.dirname(to));
  const src = fs.readFileSync(from, "utf8");
  const header = `/* Auto-organized CSS architecture — relocated from ${path.relative(ROOT, from).replace(/\\\\/g, "/")} */\n`;
  fs.writeFileSync(to, header + src.replace(/^\uFEFF/, ""), "utf8");
}

/** Split CSS into top-level rules (including @media blocks). */
function splitRules(css) {
  const rules = [];
  let i = 0;
  const n = css.length;
  while (i < n) {
    while (i < n && /\s/.test(css[i])) i++;
    if (i >= n) break;
    if (css.startsWith("/*", i)) {
      const end = css.indexOf("*/", i + 2);
      i = end < 0 ? n : end + 2;
      continue;
    }
    let j = i;
    while (j < n && css[j] !== "{") j++;
    if (j >= n) break;
    let depth = 0;
    let k = j;
    for (; k < n; k++) {
      if (css[k] === "{") depth++;
      else if (css[k] === "}") {
        depth--;
        if (depth === 0) {
          k++;
          break;
        }
      }
    }
    rules.push(css.slice(i, k).trim());
    i = k;
  }
  return rules.filter(Boolean);
}

function prettyJoin(rules) {
  return rules.join("\n\n");
}

function classifyFeatured(rule) {
  // Category-specific first
  if (
    /\.fc-flight|\.fc-route|\.fc-leg|\.fc-airline|\.fc-time|\.fc-dur|\.fc-stops|\.fc-cabin|\.fc-plane|\.fc-select|\.fc-dep|\.fc-arr/.test(
      rule,
    )
  ) {
    return "flights";
  }
  if (/\.fc-stay/.test(rule)) return "stays";
  if (/\.fc-poster/.test(rule)) return "tours-poster";
  if (/\.fc-signal|\.fc-bars/.test(rule)) return "esim";
  if (/\.fc-post/.test(rule)) return "blog-post";
  if (/\.fp\b|\.fp-/.test(rule)) return "blog-feature";
  if (/\.fs\b|\.fs-|\.fs\./.test(rule)) return "featured-section";
  if (/\.fm-pick/.test(rule)) return "featured-shared";
  if (/\.btn\b/.test(rule)) return "featured-shared";
  if (/\.fc\b|\.fc-|\.fc:|\.fc\[/.test(rule)) return "cards-base";
  if (/@keyframes\s+fc-in|fc-in\b/.test(rule)) return "cards-base";
  return "featured-shared";
}

function classifyFieldBox(rule) {
  if (/\.car-search-grid/.test(rule)) return "cars";
  if (/^footer\s+a|\bfooter a\b/.test(rule)) return "footer-link";
  if (/\.modal-|\.alert-error/.test(rule)) return "modals";
  if (/\.btn\b|\.search-btn/.test(rule)) return "buttons";
  return "forms";
}

function migrate() {
  const report = { created: [], moved: [], removed: [], notes: [] };

  // --- directories ---
  const dirs = [
    "global",
    "shared",
    "layout",
    "categories/flights",
    "categories/stays",
    "categories/tours",
    "categories/packages",
    "categories/cars",
    "categories/transfers",
    "categories/activities",
    "categories/umrah",
    "categories/esim",
    "categories/blog",
    "pages/home",
  ];
  for (const d of dirs) ensureDir(path.join(STYLES, d));

  // --- global/variables.css from tokens ---
  copyFile(path.join(STYLES, "tokens.css"), path.join(STYLES, "global", "variables.css"));
  report.moved.push("tokens.css → global/variables.css");

  // --- global/typography.css + layout.css (extracted from globals conceptually; written here) ---
  writeFile(
    path.join(STYLES, "global", "typography.css"),
    `/* Keep rem basis at browser 16px (dump does NOT set html font-size). */
html {
  font-family: var(--font-ibm-plex-arabic), var(--font-inter), "IBM Plex Sans Arabic", Inter,
    ui-sans-serif, system-ui, sans-serif;
  line-height: var(--line-height);
  color: var(--color-text);
  background: var(--background);
  -webkit-text-size-adjust: 100%;
}

body {
  margin: 0;
  min-height: 100%;
  background: var(--background);
  color: var(--color-text);
  font-family: var(--font-family), inherit;
  font-size: var(--font-size-base);
  line-height: var(--line-height);
  overflow-x: hidden;
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
}

a {
  color: inherit;
  text-decoration: none;
}

img {
  max-width: 100%;
  height: auto;
}`,
  );
  report.created.push("global/typography.css");

  writeFile(
    path.join(STYLES, "global", "layout.css"),
    `/* Dump parity: .container = mx-auto px-6 max-w-7xl (always 80rem).
   Override Tailwind v4’s responsive container breakpoints which shrink mid-desktop. */
@utility container {
  width: 100%;
  margin-inline: auto;
  max-width: 80rem;
  padding-inline: 1.5rem;
}

@media (max-width: 639px) {
  .container {
    padding-inline: 1rem;
  }
}

/* Keep hero/header shells aligned with dump .hr-wrap / .hd-inner */
.hr-wrap,
.hd-inner {
  max-width: 80rem;
}

.scrollbar-hide {
  -ms-overflow-style: none;
  scrollbar-width: none;
}
.scrollbar-hide::-webkit-scrollbar {
  display: none;
}`,
  );
  report.created.push("global/layout.css");

  writeFile(
    path.join(STYLES, "global", "reset.css"),
    `/* Minimal reset — Tailwind preflight covers most normalization.
   Intentionally empty of component rules. */`,
  );
  report.created.push("global/reset.css");

  // --- layout chrome ---
  copyFile(path.join(STYLES, "header.css"), path.join(STYLES, "layout", "header.css"));
  copyFile(path.join(STYLES, "footer.css"), path.join(STYLES, "layout", "footer.css"));
  report.moved.push("header.css → layout/header.css");
  report.moved.push("footer.css → layout/footer.css");

  // --- pages/home ---
  copyFile(path.join(STYLES, "hero.css"), path.join(STYLES, "pages", "home", "hero.css"));
  copyFile(
    path.join(STYLES, "mobile-app.css"),
    path.join(STYLES, "pages", "home", "mobile-apps.css"),
  );
  report.moved.push("hero.css → pages/home/hero.css");
  report.moved.push("mobile-app.css → pages/home/mobile-apps.css");

  // --- categories/tours/tour-card ---
  copyFile(
    path.join(STYLES, "tour-card.css"),
    path.join(STYLES, "categories", "tours", "tour-card.css"),
  );
  report.moved.push("tour-card.css → categories/tours/tour-card.css");

  // --- shared/modals from modal.css ---
  copyFile(path.join(STYLES, "modal.css"), path.join(STYLES, "shared", "modals-find-booking.css"));
  report.moved.push("modal.css → shared/modals-find-booking.css");

  // --- split field-box.css ---
  const fieldBox = fs.readFileSync(path.join(STYLES, "field-box.css"), "utf8");
  const fbRules = splitRules(fieldBox);
  const fbBuckets = {
    forms: [],
    buttons: [],
    modals: [],
    cars: [],
    "footer-link": [],
  };
  for (const r of fbRules) {
    fbBuckets[classifyFieldBox(r)].push(r);
  }

  writeFile(path.join(STYLES, "shared", "forms.css"), prettyJoin(fbBuckets.forms));
  writeFile(path.join(STYLES, "shared", "buttons.css"), prettyJoin(fbBuckets.buttons));
  writeFile(path.join(STYLES, "shared", "modals.css"), prettyJoin(fbBuckets.modals));
  writeFile(
    path.join(STYLES, "categories", "cars", "car-search.css"),
    prettyJoin(fbBuckets.cars),
  );
  report.created.push(
    "shared/forms.css",
    "shared/buttons.css",
    "shared/modals.css",
    "categories/cars/car-search.css",
  );

  // Append misplaced footer link rules into layout/footer.css
  if (fbBuckets["footer-link"].length) {
    const footerPath = path.join(STYLES, "layout", "footer.css");
    fs.appendFileSync(
      footerPath,
      "\n\n/* Relocated from field-box.css (footer link colors) */\n" +
        prettyJoin(fbBuckets["footer-link"]) +
        "\n",
    );
    report.notes.push("Moved footer a{} rules from field-box.css into layout/footer.css");
  }

  // --- split featured.css ---
  const featured = fs.readFileSync(path.join(STYLES, "featured.css"), "utf8");
  const fRules = splitRules(featured);
  const fBuckets = {
    "featured-section": [],
    "cards-base": [],
    flights: [],
    stays: [],
    "tours-poster": [],
    esim: [],
    "blog-post": [],
    "blog-feature": [],
    "featured-shared": [],
  };
  for (const r of fRules) {
    fBuckets[classifyFeatured(r)].push(r);
  }

  writeFile(
    path.join(STYLES, "pages", "home", "featured-section.css"),
    prettyJoin(fBuckets["featured-section"]),
  );
  writeFile(path.join(STYLES, "shared", "cards.css"), prettyJoin(fBuckets["cards-base"]));
  writeFile(
    path.join(STYLES, "categories", "flights", "flight-card.css"),
    prettyJoin(fBuckets.flights),
  );
  writeFile(
    path.join(STYLES, "categories", "stays", "stay-card.css"),
    prettyJoin(fBuckets.stays),
  );
  writeFile(
    path.join(STYLES, "categories", "tours", "tour-poster.css"),
    prettyJoin(fBuckets["tours-poster"]),
  );
  // Packages reuse tour poster patterns for now — stub index comment only
  writeFile(
    path.join(STYLES, "categories", "packages", "package-card.css"),
    `/* Package cards currently reuse categories/tours/tour-poster.css (.fc-poster*).
   Add package-only overrides here when package UIs diverge. */`,
  );
  writeFile(
    path.join(STYLES, "categories", "umrah", "umrah-card.css"),
    `/* Umrah featured cards reuse categories/tours/tour-poster.css (.fc-poster*).
   Add umrah-only overrides here when needed. */`,
  );
  writeFile(
    path.join(STYLES, "categories", "transfers", "transfer-card.css"),
    `/* Reserved for transfer category styles. */`,
  );
  writeFile(
    path.join(STYLES, "categories", "activities", "activity-card.css"),
    `/* Reserved for activities / excursions category styles. */`,
  );
  writeFile(
    path.join(STYLES, "categories", "esim", "esim-card.css"),
    prettyJoin(fBuckets.esim),
  );
  writeFile(
    path.join(STYLES, "categories", "blog", "blog-post.css"),
    prettyJoin(fBuckets["blog-post"]),
  );
  writeFile(
    path.join(STYLES, "categories", "blog", "blog-feature.css"),
    prettyJoin(fBuckets["blog-feature"]),
  );
  writeFile(
    path.join(STYLES, "pages", "home", "featured-shared.css"),
    prettyJoin(fBuckets["featured-shared"]),
  );

  report.created.push(
    "pages/home/featured-section.css",
    "shared/cards.css",
    "categories/flights/flight-card.css",
    "categories/stays/stay-card.css",
    "categories/tours/tour-poster.css",
    "categories/packages/package-card.css",
    "categories/umrah/umrah-card.css",
    "categories/transfers/transfer-card.css",
    "categories/activities/activity-card.css",
    "categories/esim/esim-card.css",
    "categories/blog/blog-post.css",
    "categories/blog/blog-feature.css",
    "pages/home/featured-shared.css",
  );

  // Bucket stats
  report.notes.push(
    "featured.css split: " +
      Object.entries(fBuckets)
        .map(([k, v]) => `${k}=${v.length}`)
        .join(", "),
  );
  report.notes.push(
    "field-box.css split: " +
      Object.entries(fbBuckets)
        .map(([k, v]) => `${k}=${v.length}`)
        .join(", "),
  );

  // --- layer index files (documentation + optional aggregate imports) ---
  writeFile(
    path.join(STYLES, "global", "index.css"),
    `@import "./reset.css";
@import "./variables.css";
@import "./typography.css";
@import "./layout.css";`,
  );
  writeFile(
    path.join(STYLES, "shared", "index.css"),
    `@import "./forms.css";
@import "./buttons.css";
@import "./cards.css";
@import "./modals.css";
@import "./modals-find-booking.css";`,
  );
  writeFile(
    path.join(STYLES, "layout", "index.css"),
    `@import "./header.css";
@import "./footer.css";`,
  );
  writeFile(
    path.join(STYLES, "pages", "home", "index.css"),
    `@import "./hero.css";
@import "./featured-section.css";
@import "./featured-shared.css";
@import "./mobile-apps.css";`,
  );
  writeFile(
    path.join(STYLES, "categories", "index.css"),
    `@import "./flights/flight-card.css";
@import "./stays/stay-card.css";
@import "./tours/tour-poster.css";
@import "./tours/tour-card.css";
@import "./packages/package-card.css";
@import "./umrah/umrah-card.css";
@import "./cars/car-search.css";
@import "./transfers/transfer-card.css";
@import "./activities/activity-card.css";
@import "./esim/esim-card.css";
@import "./blog/blog-post.css";
@import "./blog/blog-feature.css";`,
  );

  // --- shared utilities stub ---
  writeFile(
    path.join(STYLES, "shared", "utilities.css"),
    `/* Cross-cutting utilities that are not Tailwind.
   Prefer Tailwind utilities for new work; add dump-parity helpers here only. */`,
  );
  writeFile(
    path.join(STYLES, "shared", "badges.css"),
    `/* Reserved for shared badge / label primitives.
   Category badges currently live in category card styles. */`,
  );
  writeFile(
    path.join(STYLES, "shared", "tabs.css"),
    `/* Reserved for shared tab primitives.
   Hero tabs live in pages/home/hero.css; segmented controls in shared/forms.css. */`,
  );
  writeFile(
    path.join(STYLES, "pages", "dashboard.css"),
    `/* Reserved — no dashboard routes yet. */`,
  );
  writeFile(
    path.join(STYLES, "pages", "checkout.css"),
    `/* Reserved — no checkout routes yet. */`,
  );
  writeFile(
    path.join(STYLES, "pages", "profile.css"),
    `/* Reserved — no profile routes yet. */`,
  );

  // --- new globals.css content ---
  const globalsPath = path.join(ROOT, "src", "app", "globals.css");
  // Cascade mirrors the former flat import order as closely as possible:
  // tokens → header → hero → field-box(forms/buttons/cars/modals) → featured → tour-card → mobile-app → footer → modal
  const newGlobals = `@import "tailwindcss";
@source not "../../html-template";
@source not "../../scripts";

/* ===== A. Global foundations ===== */
@import "../styles/global/index.css";

/* ===== Layout chrome (header early — matches former order) ===== */
@import "../styles/layout/header.css";

/* ===== D. Page: home hero (formerly hero.css, early in cascade) ===== */
@import "../styles/pages/home/hero.css";

/* ===== B. Shared components (formerly field-box.css) ===== */
@import "../styles/shared/forms.css";
@import "../styles/categories/cars/car-search.css";
@import "../styles/shared/buttons.css";
@import "../styles/shared/modals.css";
@import "../styles/shared/utilities.css";
@import "../styles/shared/badges.css";
@import "../styles/shared/tabs.css";

/* ===== Featured section shell + shared card base (formerly featured.css) ===== */
@import "../styles/pages/home/featured-section.css";
@import "../styles/shared/cards.css";

/* ===== C. Category-specific (carved from featured.css + tour-card.css) ===== */
@import "../styles/categories/flights/flight-card.css";
@import "../styles/categories/stays/stay-card.css";
@import "../styles/categories/tours/tour-poster.css";
@import "../styles/categories/tours/tour-card.css";
@import "../styles/categories/packages/package-card.css";
@import "../styles/categories/umrah/umrah-card.css";
@import "../styles/categories/transfers/transfer-card.css";
@import "../styles/categories/activities/activity-card.css";
@import "../styles/categories/esim/esim-card.css";
@import "../styles/categories/blog/blog-post.css";
@import "../styles/categories/blog/blog-feature.css";

/* Featured leftovers (.btn / .fm-pick patches) after category cards */
@import "../styles/pages/home/featured-shared.css";

/* ===== D. Page: mobile apps ===== */
@import "../styles/pages/home/mobile-apps.css";

/* ===== Layout footer ===== */
@import "../styles/layout/footer.css";

/* Find-booking modal sheet (formerly modal.css — keep last for .fc-tile / .fm-pick) */
@import "../styles/shared/modals-find-booking.css";

@theme inline {
  --color-primary: #3b82f6;
  --color-background: #ffffff;
  --color-foreground: #1f2937;
  --font-sans: var(--font-inter), "Inter", "IBM Plex Sans Arabic", ui-sans-serif, system-ui,
    sans-serif;
}

:root {
  --header-text-color: #1f2937;
  --header-link-color: #1f2937;
  --background: #ffffff;
  --foreground: #1f2937;
}
`;
  fs.writeFileSync(globalsPath, newGlobals, "utf8");
  report.moved.push("src/app/globals.css rewritten as architecture entrypoint");

  // --- remove old flat files (after successful write) ---
  const oldFiles = [
    "tokens.css",
    "header.css",
    "footer.css",
    "hero.css",
    "mobile-app.css",
    "tour-card.css",
    "modal.css",
    "field-box.css",
    "featured.css",
  ];
  for (const f of oldFiles) {
    const p = path.join(STYLES, f);
    if (fs.existsSync(p)) {
      fs.unlinkSync(p);
      report.removed.push(`styles/${f}`);
    }
  }

  // Write migration report
  const reportPath = path.join(STYLES, "ARCHITECTURE.md");
  fs.writeFileSync(
    reportPath,
    `# CSS Architecture

## Layers

1. **global/** — tokens, typography, layout foundations
2. **shared/** — forms, buttons, base cards, modals, utilities
3. **layout/** — header, footer
4. **categories/** — flights, stays, tours, packages, cars, transfers, activities, umrah, esim, blog
5. **pages/** — home (hero, featured section, mobile apps); stubs for dashboard/checkout/profile

## Import order

Defined in \`src/app/globals.css\` (Tailwind → global → shared → layout → categories → pages → find-booking modal).

## Migration notes

${report.notes.map((n) => `- ${n}`).join("\n")}

## Created

${report.created.map((n) => `- ${n}`).join("\n")}

## Moved

${report.moved.map((n) => `- ${n}`).join("\n")}

## Removed (flat originals)

${report.removed.map((n) => `- ${n}`).join("\n")}
`,
    "utf8",
  );

  console.log(JSON.stringify(report, null, 2));
  console.log("Wrote", reportPath);
}

migrate();
