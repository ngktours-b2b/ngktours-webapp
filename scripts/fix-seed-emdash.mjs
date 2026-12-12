import fs from "node:fs";

for (const file of ["database-ngk.sql", "database-ngk-patch.sql"]) {
  let source = fs.readFileSync(file, "utf8");
  const before = source;
  source = source.replace(/more � curated/g, "more — curated");
  source = source.replace(/more \uFFFD curated/g, "more — curated");
  // common mojibake for em dash
  source = source.replace(/more â curated/g, "more — curated");
  source = source.replace(/Phase CMS Pages \(Phase 1\) �/g, "Phase CMS Pages (Phase 1) —");
  source = source.replace(/Phase CMS Pages \(Phase 1\) â/g, "Phase CMS Pages (Phase 1) —");
  fs.writeFileSync(file, source, "utf8");
  console.log(file, source !== before);
}
