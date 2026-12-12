import fs from "node:fs";

for (const file of ["database-ngk.sql", "database-ngk-patch.sql"]) {
  const nl = fs.readFileSync(file, "utf8").includes("\r\n") ? "\r\n" : "\n";
  const lines = fs.readFileSync(file, "utf8").replace(/\r\n/g, "\n").split("\n");

  // Within cms_pages seed SELECT blocks, change the status literal after page kind/context.
  // Heuristic: a line that is exactly "  'draft'," and the previous non-empty nearby lines
  // include one of the three seed slugs within the last 8 lines.
  let changes = 0;
  for (let i = 0; i < lines.length; i += 1) {
    if (lines[i] !== "  'draft',") continue;
    const window = lines.slice(Math.max(0, i - 8), i).join("\n");
    if (
      window.includes("'home',") ||
      window.includes("'all-destinations',") ||
      window.includes("'destination-detail',")
    ) {
      lines[i] = "  'published',";
      changes += 1;
    }
  }

  fs.writeFileSync(file, lines.join(nl), "utf8");
  console.log(`${file}: changed ${changes} seed status literals`);
}
