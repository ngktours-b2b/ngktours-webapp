/**
 * Apply the consolidated database-ngk.sql to a linked Supabase Postgres database.
 *
 * Requires a direct Postgres connection string (not the REST API key):
 *   SUPABASE_DB_URL=postgresql://postgres.[ref]:[DB_PASSWORD]@aws-0-....pooler.supabase.com:6543/postgres
 *   # or
 *   DATABASE_URL=...
 *
 * Usage:
 *   npm run db:apply-schema
 */

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Client } from "pg";

function requireDbUrl(): string {
  const value =
    process.env.SUPABASE_DB_URL?.trim() ||
    process.env.DATABASE_URL?.trim() ||
    process.env.POSTGRES_URL?.trim();
  if (!value) {
    throw new Error(
      "Missing SUPABASE_DB_URL (or DATABASE_URL). Copy the Postgres URI from Supabase → Project Settings → Database.",
    );
  }
  return value;
}

async function main(): Promise<void> {
  const connectionString = requireDbUrl();
  const sqlPath = resolve(process.cwd(), "database-ngk.sql");
  const sql = readFileSync(sqlPath, "utf8");

  const client = new Client({
    connectionString,
    ssl: { rejectUnauthorized: false },
    connectionTimeoutMillis: 20_000,
  });

  console.log(`[INFO] Applying ${sqlPath} ...`);
  await client.connect();
  try {
    await client.query(sql);
    console.log("[OK] database-ngk.sql applied successfully.");
  } finally {
    await client.end();
  }
}

main().catch((err: unknown) => {
  console.error("[ERROR]", err instanceof Error ? err.message : String(err));
  process.exit(1);
});
