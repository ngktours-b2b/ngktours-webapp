import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import {
  MATERIAL_SYMBOLS_ICONS,
  MATERIAL_SYMBOLS_ICON_SET,
} from "./material-symbols-manifest";
import { TOUR_MASTER_ICON_OPTIONS } from "../cms/tours-master-icons";
import { SEARCH_FILTER_ICON_ALLOWLIST } from "../cms/search-filters/constants";

const REPO_ROOT = path.resolve(__dirname, "..", "..", "..");
const SRC_DIR = path.join(REPO_ROOT, "src");
const WOFF2_PATH = path.join(
  REPO_ROOT,
  "public",
  "fonts",
  "material-symbols-outlined.woff2",
);
const SQL_PATH = path.join(REPO_ROOT, "database-ngk.sql");

const VALID_ICON_NAME_RE = /^[a-z][a-z0-9_]*$/;

function walkTsFiles(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkTsFiles(full, out);
    } else if (/\.(ts|tsx)$/.test(entry.name) && !entry.name.endsWith(".test.ts")) {
      out.push(full);
    }
  }
  return out;
}

function collectReferencedIconsFromSrc(): Map<string, string[]> {
  const refs = new Map<string, string[]>();
  const add = (icon: string, relFile: string) => {
    if (!VALID_ICON_NAME_RE.test(icon)) return;
    const list = refs.get(icon) ?? [];
    if (!list.includes(relFile)) list.push(relFile);
    refs.set(icon, list);
  };

  for (const file of walkTsFiles(SRC_DIR)) {
    const rel = path.relative(REPO_ROOT, file).replace(/\\/g, "/");
    if (rel === "src/lib/icons/material-symbols-manifest.ts") continue;

    const txt = fs.readFileSync(file, "utf8");

    // 1. Static and dynamic <MaterialIcon ...> tags
    for (const tagMatch of txt.matchAll(/<MaterialIcon\b[^>]*>/g)) {
      const tag = tagMatch[0];
      const staticMatch = tag.match(/\bname="([a-z][a-z0-9_]*)"/);
      if (staticMatch) {
        add(staticMatch[1], rel);
        continue;
      }
      const dynMatch = tag.match(/\bname=\{([^}]+)\}/);
      if (dynMatch) {
        const expr = dynMatch[1];
        for (const lit of expr.matchAll(/["']([a-z][a-z0-9_]*)["']/g)) {
          const idx = lit.index ?? 0;
          const before = expr.slice(Math.max(0, idx - 8), idx);
          if (/===|!==/.test(before)) continue;
          add(lit[1], rel);
        }
      }
    }

    // 2. Raw <span className="...material-symbols-outlined...">icon_name</span>
    for (const m of txt.matchAll(
      /material-symbols-outlined[^>]*>\s*([a-z][a-z0-9_]*)\s*</g,
    )) {
      add(m[1], rel);
    }

    // 3. Config/object icon fields (nav, cards, CMS nav, booking overview, etc.)
    for (const m of txt.matchAll(
      /\b(?:icon|iconName|defaultIcon)\s*:\s*["']([a-z][a-z0-9_]*)["']/g,
    )) {
      add(m[1], rel);
    }

    // 4. Payment method icon maps (PAY_ICONS)
    if (txt.includes("PAY_ICONS")) {
      const pm = txt.match(/PAY_ICONS[^=]*=\s*\{([^}]+)\}/);
      if (pm) {
        for (const v of pm[1].matchAll(/:\s*["']([a-z][a-z0-9_]*)["']/g)) {
          add(v[1], rel);
        }
      }
    }

    // 5. Component props that forward Material Symbols names (icon="...", etc.)
    for (const m of txt.matchAll(
      /\b(?:icon|startIcon|endIcon|iconName)="([a-z][a-z0-9_]*)"/g,
    )) {
      add(m[1], rel);
    }
  }

  return refs;
}

describe("Material Symbols manifest integrity & drift protection", () => {
  it("contains only valid lowercase Material Symbols ligature identifiers", () => {
    for (const name of MATERIAL_SYMBOLS_ICONS) {
      assert.match(
        name,
        VALID_ICON_NAME_RE,
        `Invalid Material Symbols icon name in manifest: "${name}"`,
      );
    }
  });

  it("has no duplicate entries", () => {
    assert.equal(
      MATERIAL_SYMBOLS_ICON_SET.size,
      MATERIAL_SYMBOLS_ICONS.length,
      "Duplicate icon names detected in MATERIAL_SYMBOLS_ICONS",
    );
  });

  it("is strictly alphabetically sorted (required by Google Fonts icon_names API)", () => {
    const sorted = [...MATERIAL_SYMBOLS_ICONS].sort();
    assert.deepEqual([...MATERIAL_SYMBOLS_ICONS], sorted);
  });

  it("includes every icon in TOUR_MASTER_ICON_OPTIONS", () => {
    const missing = TOUR_MASTER_ICON_OPTIONS.map((o) => o.name).filter(
      (name) => !MATERIAL_SYMBOLS_ICON_SET.has(name),
    );
    assert.deepEqual(
      missing,
      [],
      `Missing TOUR_MASTER_ICON_OPTIONS icons from manifest: ${missing.join(", ")}`,
    );
  });

  it("includes every icon in SEARCH_FILTER_ICON_ALLOWLIST", () => {
    const missing = SEARCH_FILTER_ICON_ALLOWLIST.filter(
      (name) => !MATERIAL_SYMBOLS_ICON_SET.has(name),
    );
    assert.deepEqual(
      missing,
      [],
      `Missing SEARCH_FILTER_ICON_ALLOWLIST icons from manifest: ${missing.join(", ")}`,
    );
  });

  it("includes every static and dynamic Material Symbols icon referenced in src/", () => {
    const refs = collectReferencedIconsFromSrc();
    const missing: string[] = [];
    for (const [icon, files] of refs.entries()) {
      if (!MATERIAL_SYMBOLS_ICON_SET.has(icon)) {
        missing.push(`${icon} (${files.slice(0, 2).join(", ")})`);
      }
    }
    assert.deepEqual(
      missing,
      [],
      `Found Material Symbols icons in src/ missing from manifest (add them to src/lib/icons/material-symbols-manifest.ts and run 'node scripts/sync-material-symbols.mjs'): ${missing.join("; ")}`,
    );
  });

  it("includes all database-seeded icon names in database-ngk.sql", () => {
    if (!fs.existsSync(SQL_PATH)) return;
    const sql = fs.readFileSync(SQL_PATH, "utf8");
    const dbIcons = new Set<string>();

    // Search filters JSON seeds: "icon": "flight_takeoff"
    for (const m of sql.matchAll(/"icon"\s*:\s*"([a-z][a-z0-9_]*)"/g)) {
      dbIcons.add(m[1]);
    }

    // Master data seed INSERTs (top-level seeds with explicit (slug, name, icon, ...) or (kind, slug, name, icon, ...))
    const insertBlocks = sql.matchAll(
      /^INSERT INTO public\.cms_(?:tour_categories|tour_types|tour_themes|service_features)\s*\(([^)]+)\)\s*\r?\nVALUES\s*\r?\n([\s\S]*?)ON CONFLICT/gm,
    );
    for (const block of insertBlocks) {
      const colNames = block[1].split(",").map((c) => c.trim());
      const iconIdx = colNames.indexOf("icon");
      if (iconIdx < 0) continue;
      for (const row of block[2].matchAll(/^\s*\(([^)]+)\)/gm)) {
        const cols = [...row[1].matchAll(/'([^']*)'/g)].map((c) => c[1]);
        const candidate = cols[iconIdx];
        if (candidate && VALID_ICON_NAME_RE.test(candidate)) {
          dbIcons.add(candidate);
        }
      }
    }

    const missing = [...dbIcons]
      .filter((name) => !MATERIAL_SYMBOLS_ICON_SET.has(name))
      .sort();
    assert.deepEqual(
      missing,
      [],
      `Database-seeded icons missing from manifest: ${missing.join(", ")}`,
    );
  });

  it("ships a valid self-hosted subsetted WOFF2 binary at public/fonts/material-symbols-outlined.woff2", () => {
    assert.equal(
      fs.existsSync(WOFF2_PATH),
      true,
      "Missing self-hosted font at public/fonts/material-symbols-outlined.woff2",
    );
    const buf = fs.readFileSync(WOFF2_PATH);
    assert.equal(
      buf.subarray(0, 4).toString("ascii"),
      "wOF2",
      "public/fonts/material-symbols-outlined.woff2 does not have a valid WOFF2 header",
    );
    assert.ok(
      buf.length > 10_000 && buf.length < 150_000,
      `Unexpected WOFF2 size (${buf.length} bytes); expected subsetted font well under 150 KB`,
    );
  });
});
