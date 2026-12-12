import fs from "node:fs";

for (const file of ["database-ngk.sql", "database-ngk-patch.sql"]) {
  let source = fs.readFileSync(file, "utf8");
  const from = "[0-9a-f]{12} THEN";
  const to = "[0-9a-f]{12}$' THEN";
  const count = source.split(from).length - 1;
  // Avoid double-fixing already fixed lines.
  const safeFrom = "[0-9a-f]{12}$' THEN";
  const already = source.split(safeFrom).length - 1;
  if (count > 0) {
    source = source.split(from).join(to);
    fs.writeFileSync(file, source, "utf8");
  }
  console.log(`${file}: replaced=${count}, alreadyFixed=${already}`);
}
