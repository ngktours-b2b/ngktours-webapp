import fs from "node:fs";

const file = "database-ngk-patch.sql";
const source = fs.readFileSync(file, "utf8");
const marker =
  "WHERE slug IN ('home', 'all-destinations', 'destination-detail')\nORDER BY slug;";
const idx = source.indexOf(marker);
if (idx < 0) {
  // try CRLF
  const marker2 = marker.replace(/\n/g, "\r\n");
  const idx2 = source.indexOf(marker2);
  if (idx2 < 0) {
    console.error("marker not found");
    process.exit(1);
  }
  const end = idx2 + marker2.length;
  fs.writeFileSync(file, source.slice(0, end) + "\r\n", "utf8");
  console.log("trimmed CRLF at", end);
  process.exit(0);
}
const end = idx + marker.length;
fs.writeFileSync(file, source.slice(0, end) + "\n", "utf8");
console.log("trimmed LF at", end, "lines", source.slice(0, end).split("\n").length);
