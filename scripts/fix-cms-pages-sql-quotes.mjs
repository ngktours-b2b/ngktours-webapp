import fs from "node:fs";

const files = ["database-ngk.sql", "database-ngk-patch.sql"];

for (const file of files) {
  const original = fs.readFileSync(file, "utf8");
  const nl = original.includes("\r\n") ? "\r\n" : "\n";
  const lines = original.replace(/\r\n/g, "\n").split("\n");

  const next = lines.map((line) => {
    if (line === "AS $") return "AS $$";
    if (line === "$;") return "$$;";
    if (
      line.includes("v_id !~*") &&
      line.includes("[0-9a-f]{12} THEN") &&
      !line.includes("[0-9a-f]{12}$'")
    ) {
      return line.replace(
        "v_id !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12} THEN",
        "v_id !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN",
      );
    }
    if (line.includes("Phase 4.2 â")) {
      return line.replace("Phase 4.2 â", "Phase 4.2 —");
    }
    return line;
  });

  const source = next.join(nl);
  fs.writeFileSync(file, source, "utf8");

  const asBroken = next.filter((l) => l === "AS $").length;
  const endBroken = next.filter((l) => l === "$;").length;
  const uuidBad = next.some(
    (l) => l.includes("v_id !~*") && l.includes("{12} THEN") && !l.includes("{12}$'"),
  );
  console.log(
    `${file}: asBroken=${asBroken} endBroken=${endBroken} uuidBad=${uuidBad}`,
  );
}
