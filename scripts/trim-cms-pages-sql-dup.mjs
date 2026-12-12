import fs from "node:fs";

const file = "database-ngk.sql";
const source = fs.readFileSync(file, "utf8");
const marker = "NOTIFY pgrst, 'reload schema';";
const first = source.indexOf(marker);
const cmsStart = source.indexOf("-- CMS Pages / section templates");
if (cmsStart < 0) {
  // try alternate header
}
const notifyInCms = source.indexOf(marker, cmsStart > 0 ? cmsStart : 0);
if (notifyInCms < 0) {
  console.error("NOTIFY after cms pages not found");
  process.exit(1);
}
const end = notifyInCms + marker.length;
let trimmed = source.slice(0, end);
if (!trimmed.endsWith("\n")) trimmed += "\n";

// Ensure we don't leave trailing garbage; keep file ending with newline.
fs.writeFileSync(file, trimmed, "utf8");
console.log(`trimmed ${file} to ${trimmed.split(/\r?\n/).length} lines`);
