/**
 * Regenerates the self-hosted subsetted Material Symbols Outlined WOFF2 binary
 * (`public/fonts/material-symbols-outlined.woff2`) from the canonical manifest
 * in `src/lib/icons/material-symbols-manifest.ts`.
 *
 * Usage:
 *   node scripts/sync-material-symbols.mjs
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, "..");

const MANIFEST_PATH = path.join(
  ROOT,
  "src",
  "lib",
  "icons",
  "material-symbols-manifest.ts",
);
const OUTPUT_PATH = path.join(
  ROOT,
  "public",
  "fonts",
  "material-symbols-outlined.woff2",
);

const CHROME_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

function readIconsFromManifest() {
  const content = fs.readFileSync(MANIFEST_PATH, "utf8");
  const match = content.match(
    /export const MATERIAL_SYMBOLS_ICONS\s*=\s*\[([\s\S]*?)\]\s*as const;/,
  );
  if (!match) {
    throw new Error("Could not parse MATERIAL_SYMBOLS_ICONS from manifest.");
  }
  const icons = [...match[1].matchAll(/"([a-z][a-z0-9_]*)"/g)].map(
    (m) => m[1],
  );
  if (icons.length === 0) {
    throw new Error("Manifest icon list is empty.");
  }
  const sortedUnique = [...new Set(icons)].sort();
  if (sortedUnique.length !== icons.length) {
    throw new Error("Manifest contains duplicate icon names.");
  }
  for (let i = 0; i < icons.length; i++) {
    if (icons[i] !== sortedUnique[i]) {
      throw new Error(
        `Manifest is not strictly alphabetically sorted at index ${i} (${icons[i]} vs ${sortedUnique[i]}).`,
      );
    }
  }
  return icons;
}

async function main() {
  const icons = readIconsFromManifest();
  const cssUrl =
    "https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:" +
    `opsz,wght,FILL,GRAD@24,200..400,0..1,0&icon_names=${icons.join(",")}&display=block`;

  console.log(`Requesting Google Fonts subset for ${icons.length} icons...`);
  const cssRes = await fetch(cssUrl, { headers: { "User-Agent": CHROME_UA } });
  if (!cssRes.ok) {
    const body = await cssRes.text();
    throw new Error(
      `Google Fonts CSS request failed (${cssRes.status}): ${body.slice(0, 300)}`,
    );
  }
  const css = await cssRes.text();

  const urlMatches = [...css.matchAll(/url\((https:\/\/[^)]+)\)/g)].map(
    (m) => m[1],
  );
  if (urlMatches.length !== 1) {
    throw new Error(
      `Expected exactly 1 WOFF2 URL in Google Fonts CSS, got ${urlMatches.length}.`,
    );
  }

  const fontUrl = urlMatches[0];
  const fontRes = await fetch(fontUrl, { headers: { "User-Agent": CHROME_UA } });
  if (!fontRes.ok) {
    throw new Error(`WOFF2 download failed (${fontRes.status}).`);
  }
  const buf = Buffer.from(await fontRes.arrayBuffer());

  // Validate WOFF2 magic signature ("wOF2" = 0x77 0x4F 0x46 0x32)
  if (buf.length < 4 || buf.subarray(0, 4).toString("ascii") !== "wOF2") {
    throw new Error("Downloaded binary is not a valid WOFF2 file.");
  }
  if (buf.length > 250_000) {
    throw new Error(
      `Unexpectedly large WOFF2 (${buf.length} bytes). Refusing to overwrite with full font.`,
    );
  }

  fs.mkdirSync(path.dirname(OUTPUT_PATH), { recursive: true });
  fs.writeFileSync(OUTPUT_PATH, buf);

  console.log(
    `Saved ${OUTPUT_PATH} (${buf.length} bytes / ${(buf.length / 1024).toFixed(2)} KB) for ${icons.length} icons.`,
  );
  console.log(`CSS @font-face font-weight check: ${css.match(/font-weight:\s*[^;]+;/)?.[0] ?? "n/a"}`);
  console.log(`Source font version: ${fontUrl.match(/[?&]v=([^&]+)/)?.[1] ?? "unknown"}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
