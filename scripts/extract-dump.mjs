/**
 * One-off extractor: pulls CSS blocks + data-URI images from the SingleFile home dump.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import crypto from "node:crypto";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");
const dumpPath = path.join(
  root,
  "html-template",
  "Home Page with all tabs",
  "Home Page.html",
);

console.log("Reading dump…", dumpPath);
const html = fs.readFileSync(dumpPath, "utf8");
console.log(`Loaded ${(html.length / 1e6).toFixed(1)} MB`);

const outStyles = path.join(root, "src", "styles");
const outPublic = path.join(root, "public");
const manifest = { images: [], sfImgs: {} };

fs.mkdirSync(outStyles, { recursive: true });

// --- Extract <style> blocks ---
const styleBlocks = [];
const styleRe = /<style([^>]*)>([\s\S]*?)<\/style>/gi;
let m;
while ((m = styleRe.exec(html))) {
  styleBlocks.push({ attrs: m[1] || "", css: m[2] });
}
console.log(`Found ${styleBlocks.length} style blocks`);

function pickCss(predicate) {
  return styleBlocks
    .filter((b) => predicate(b.css, b.attrs))
    .map((b) => b.css)
    .join("\n\n");
}

// Design tokens from first :root with --font-family Inter (not sf-img)
let tokensCss = "";
for (const b of styleBlocks) {
  const match = b.css.match(
    /:root\{(--font-family:"Inter"[^}]*)\}/,
  );
  if (match) {
    tokensCss = `:root{${match[1]}}`;
    break;
  }
}

// Also grab hero spring vars
let heroRoot = "";
for (const b of styleBlocks) {
  if (b.css.includes("--hr-ease") && b.css.includes(".hr{")) {
    // strip sf-hidden attribute noise; keep full CSS
    heroRoot = b.css;
    break;
  }
}

const headerCss = pickCss((c) => c.includes(".site-header{") && c.includes("--hd-h"));
const fieldBoxCss = pickCss(
  (c, a) => a.includes("tailwindcss") || c.includes(".field-box{"),
);
const featuredCss = pickCss(
  (c) =>
    (c.includes(".fs{") || c.includes(".fs ")) &&
    (c.includes(".fs-head") || c.includes(".fs-card") || c.includes(".fs-more")),
);
const footerCss = pickCss((c) => c.includes(".ft{") || c.includes(".ft-top"));
const modalCss = pickCss(
  (c) => c.includes(".fm{") || c.includes(".fm-box") || c.includes(".modal-content"),
);

// Tailwind preflight-ish / utilities already in dump - skip huge precompiled tw sheet
// Keep only component layers we need

fs.writeFileSync(path.join(outStyles, "tokens.css"), tokensCss + "\n");
fs.writeFileSync(path.join(outStyles, "header.css"), headerCss + "\n");
fs.writeFileSync(path.join(outStyles, "hero.css"), heroRoot + "\n");
fs.writeFileSync(path.join(outStyles, "field-box.css"), fieldBoxCss + "\n");
fs.writeFileSync(path.join(outStyles, "featured.css"), featuredCss + "\n");
fs.writeFileSync(path.join(outStyles, "footer.css"), footerCss + "\n");
fs.writeFileSync(path.join(outStyles, "modal.css"), modalCss + "\n");

console.log("Wrote style files:", {
  tokens: tokensCss.length,
  header: headerCss.length,
  hero: heroRoot.length,
  fieldBox: fieldBoxCss.length,
  featured: featuredCss.length,
  footer: footerCss.length,
  modal: modalCss.length,
});

// --- Extract --sf-img-N ---
const sfRe = /--sf-img-(\d+):\s*url\("(data:image\/[^"]+)"\)/g;
while ((m = sfRe.exec(html))) {
  const id = m[1];
  const dataUri = m[2];
  const saved = saveDataUri(dataUri, path.join(outPublic, "brand"), `sf-img-${id}`);
  if (saved) {
    manifest.sfImgs[id] = saved.publicPath;
    console.log(`sf-img-${id} -> ${saved.publicPath} (${saved.bytes} bytes)`);
  }
}

// Map known logos
if (manifest.sfImgs["3"]) {
  const src = path.join(root, "public", manifest.sfImgs["3"].replace(/^\//, ""));
  const dest = path.join(outPublic, "brand", "logo" + path.extname(src));
  fs.copyFileSync(src, dest);
  manifest.logo = "/brand/logo" + path.extname(src);
}
if (manifest.sfImgs["4"]) {
  const src = path.join(root, "public", manifest.sfImgs["4"].replace(/^\//, ""));
  const dest = path.join(outPublic, "brand", "logo-inverted" + path.extname(src));
  fs.copyFileSync(src, dest);
  manifest.logoInverted = "/brand/logo-inverted" + path.extname(src);
}

// --- Extract unique JPEG/PNG from img src= and :src patterns for featured ---
const dataUriRe = /data:image\/(jpeg|png|webp|gif|svg\+xml);base64,([A-Za-z0-9+/=]+)/g;
const seen = new Map(); // hash -> public path
let imgIndex = 0;
const buckets = {
  hero: path.join(outPublic, "hero"),
  tours: path.join(outPublic, "featured", "tours"),
  flights: path.join(outPublic, "featured", "flights"),
  stays: path.join(outPublic, "featured", "stays"),
  umrah: path.join(outPublic, "featured", "umrah"),
  esim: path.join(outPublic, "featured", "esim"),
  blogs: path.join(outPublic, "featured", "blogs"),
  misc: path.join(outPublic, "featured", "misc"),
};
for (const d of Object.values(buckets)) fs.mkdirSync(d, { recursive: true });

// Context-aware: look at surrounding 200 chars for section hints
function bucketFor(index) {
  const start = Math.max(0, index - 400);
  const ctx = html.slice(start, index + 80).toLowerCase();
  if (ctx.includes("hr-bg") || ctx.includes("hr-bg-layer")) return "hero";
  if (ctx.includes("toursfeatured") || ctx.includes("featured tours") || ctx.includes("tour"))
    return "tours";
  if (ctx.includes("flightsfeatured") || ctx.includes("featured flights")) return "flights";
  if (ctx.includes("staysfeatured") || ctx.includes("featured properties")) return "stays";
  if (ctx.includes("umrah")) return "umrah";
  if (ctx.includes("esim")) return "esim";
  if (ctx.includes("blogsfeatured") || ctx.includes("blog")) return "blogs";
  return "misc";
}

while ((m = dataUriRe.exec(html))) {
  const full = m[0];
  // Skip tiny placeholders / fonts already handled
  if (full.length < 500) continue;
  const hash = crypto.createHash("md5").update(full.slice(0, 2000)).digest("hex").slice(0, 10);
  if (seen.has(hash)) continue;

  const ext = m[1] === "jpeg" ? "jpg" : m[1] === "svg+xml" ? "svg" : m[1];
  // Skip huge SVG font-like or empty
  if (ext === "svg" && full.length > 200_000) continue;

  const bucket = bucketFor(m.index);
  const dir = buckets[bucket];
  imgIndex += 1;
  const filename = `${bucket}-${String(imgIndex).padStart(3, "0")}-${hash}.${ext}`;
  const filePath = path.join(dir, filename);

  try {
    if (ext === "svg") {
      // may be url-encoded not base64
      if (full.includes(";base64,")) {
        fs.writeFileSync(filePath, Buffer.from(m[2], "base64"));
      } else continue;
    } else {
      fs.writeFileSync(filePath, Buffer.from(m[2], "base64"));
    }
    const finalPublic =
      bucket === "hero" ? `/hero/${filename}` : `/featured/${bucket}/${filename}`;
    seen.set(hash, finalPublic);
    manifest.images.push({
      hash,
      bucket,
      path: finalPublic,
      bytes: fs.statSync(filePath).size,
    });
  } catch (e) {
    console.warn("skip image", e.message);
  }
}

console.log(`Extracted ${manifest.images.length} unique images`);
fs.writeFileSync(
  path.join(root, "scripts", "asset-manifest.json"),
  JSON.stringify(manifest, null, 2),
);
console.log("Wrote scripts/asset-manifest.json");

function saveDataUri(dataUri, dir, basename) {
  fs.mkdirSync(dir, { recursive: true });
  const match = dataUri.match(/^data:image\/([\w+.-]+);base64,(.+)$/);
  if (!match) return null;
  let ext = match[1];
  if (ext === "jpeg") ext = "jpg";
  if (ext === "svg+xml") ext = "svg";
  const buf = Buffer.from(match[2], "base64");
  const filename = `${basename}.${ext}`;
  fs.writeFileSync(path.join(dir, filename), buf);
  return { publicPath: `/brand/${filename}`, bytes: buf.length };
}
