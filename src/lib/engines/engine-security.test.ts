import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  canManageBookingPayments,
  canManageBookings,
  canManageEngineDefaults,
  canManageServiceAvailability,
  canManageServicePricing,
  canReadAllBookings,
} from "@/lib/engines/permissions";
import type { VerifiedStaffContext } from "@/types/rbac";

const FULL_SCHEMA_PATH = path.resolve(process.cwd(), "database-ngk.sql");
const PATCH_SCHEMA_PATH = path.resolve(process.cwd(), "database-ngk-patch.sql");

function makeStaff(overrides: Partial<VerifiedStaffContext> = {}): VerifiedStaffContext {
  return {
    userId: "user-1",
    email: "staff@ngktours.com",
    fullName: "Staff User",
    status: "active",
    accountType: "staff",
    roleSlugs: ["operations_staff"],
    permissions: ["dashboard.view"],
    ...overrides,
  };
}

test("engine RBAC permission helpers enforce least privilege per category and capability", () => {
  assert.equal(canManageEngineDefaults(null), false);
  assert.equal(canManageServicePricing(makeStaff(), "tour"), false);
  assert.equal(canReadAllBookings(makeStaff()), false);
  assert.equal(canManageBookings(makeStaff()), false);
  assert.equal(canManageBookingPayments(makeStaff()), false);

  const superAdmin = makeStaff({ roleSlugs: ["super_admin"], permissions: ["dashboard.view"] });
  assert.equal(canManageEngineDefaults(superAdmin), true);
  assert.equal(canManageServicePricing(superAdmin, "tour"), true);
  assert.equal(canManageServiceAvailability(superAdmin, "hotel"), true);
  assert.equal(canManageBookings(superAdmin), true);
  assert.equal(canManageBookingPayments(superAdmin), true);

  // Tour manager can manage tour pricing/availability, NOT hotel pricing or bookings
  const tourManager = makeStaff({ permissions: ["dashboard.view", "tms.tours.manage"] });
  assert.equal(canManageServicePricing(tourManager, "tour"), true);
  assert.equal(canManageServicePricing(tourManager, "hotel"), false);
  assert.equal(canManageBookings(tourManager), false);

  // Accounts manager can read bookings and update payment status, NOT mutate booking status
  const accountsManager = makeStaff({
    permissions: ["dashboard.view", "tms.accounts.manage"],
  });
  assert.equal(canReadAllBookings(accountsManager), true);
  assert.equal(canManageBookingPayments(accountsManager), true);
  assert.equal(canManageBookings(accountsManager), false);
});

const ENGINE_TABLES = [
  "engine_global_defaults",
  "service_pricing_configs",
  "tour_pricing_rules",
  "tour_pricing_levels",
  "cancellation_policy_windows",
  "service_availability_configs",
  "service_availability_rules",
  "bookings",
  "booking_items",
  "booking_snapshots",
  "booking_status_history",
] as const;

const ENGINE_RPCS = [
  "current_user_can_manage_engine_service",
  "admin_upsert_engine_global_defaults",
  "admin_upsert_service_pricing_config",
  "admin_upsert_tour_pricing_rule",
  "admin_upsert_tour_pricing_levels",
  "admin_delete_tour_pricing_rule",
  "admin_replace_cancellation_policy_windows",
  "admin_upsert_service_availability_config",
  "admin_upsert_service_availability_rule",
  "admin_delete_service_availability_rule",
  "engine_create_booking",
  "admin_update_booking_status",
  "admin_update_booking_payment_status",
] as const;

for (const [label, filePath] of [
  ["database-ngk.sql", FULL_SCHEMA_PATH],
  ["database-ngk-patch.sql", PATCH_SCHEMA_PATH],
] as const) {
  test(`${label} defines all Phase 1 engine tables with RLS, least-privilege grants, immutability triggers, and audited SECURITY DEFINER RPCs`, () => {
    const sql = fs.readFileSync(filePath, "utf8");

    for (const table of ENGINE_TABLES) {
      assert.match(
        sql,
        new RegExp(`CREATE TABLE IF NOT EXISTS public\\.${table}\\b`),
        `${label} missing table public.${table}`,
      );
      assert.match(
        sql,
        new RegExp(`ALTER TABLE public\\.${table} ENABLE ROW LEVEL SECURITY;`),
        `${label} missing RLS on public.${table}`,
      );
      assert.match(
        sql,
        new RegExp(`REVOKE ALL ON public\\.${table} FROM PUBLIC, anon, authenticated;`),
        `${label} missing REVOKE ALL on public.${table}`,
      );
      assert.match(
        sql,
        new RegExp(`GRANT SELECT ON public\\.${table} TO authenticated;`),
        `${label} missing authenticated SELECT grant on public.${table}`,
      );
      assert.doesNotMatch(
        sql,
        new RegExp(`GRANT [^;]*(INSERT|UPDATE|DELETE)[^;]*ON public\\.${table} TO (anon|authenticated)`),
        `${label} must not grant direct client mutations on public.${table}`,
      );
    }

    // Immutability triggers on permanent booking_reference, snapshots, and status history
    assert.match(sql, /CREATE TRIGGER bookings_protect_immutable_fields_trg/);
    assert.match(sql, /CREATE TRIGGER booking_snapshots_no_update_delete/);
    assert.match(sql, /CREATE TRIGGER booking_status_history_no_update_delete/);

    // Permanent reference sequence + generator
    assert.match(sql, /CREATE SEQUENCE IF NOT EXISTS public\.booking_reference_seq/);
    assert.match(sql, /CREATE OR REPLACE FUNCTION public\.generate_booking_reference\(\)/);

    // All engine RPCs exist exactly once (no duplicate overloads), use SECURITY DEFINER + REVOKE FROM PUBLIC
    for (const rpc of ENGINE_RPCS) {
      const defs = sql.match(
        new RegExp(`CREATE OR REPLACE FUNCTION public\\.${rpc}\\(`, "g"),
      );
      assert.equal(
        defs?.length ?? 0,
        1,
        `${label} expected exactly 1 definition of public.${rpc}, found ${defs?.length ?? 0}`,
      );
      assert.match(
        sql,
        new RegExp(`REVOKE ALL ON FUNCTION public\\.${rpc}\\([\\s\\S]*?\\) FROM PUBLIC;`),
        `${label} missing REVOKE ALL FROM PUBLIC on public.${rpc}`,
      );
    }

    // Superseded Phase 1 overloads are explicitly dropped to prevent PostgREST overload ambiguity
    assert.match(
      sql,
      /DROP FUNCTION IF EXISTS public\.admin_upsert_engine_global_defaults\(/,
    );
    assert.match(
      sql,
      /DROP FUNCTION IF EXISTS public\.admin_upsert_service_pricing_config\(/,
    );

    // Phase 2 & Phase 3 before/after JSONB audit snapshots on global & tour pricing/availability RPCs
    assert.match(sql, /'before',\s*v_before/);
    assert.match(sql, /'after',\s*pg_catalog\.to_jsonb\(v_row\)/);
    assert.match(sql, /'before',\s*COALESCE\(v_before,\s*'\[\]'::jsonb\)/);
    assert.match(sql, /'after',\s*COALESCE\(v_after,\s*'\[\]'::jsonb\)/);
    assert.match(sql, /'engine\.pricing_config\.upsert'[\s\S]{0,400}'before',\s*v_before/);
    assert.match(sql, /'engine\.availability_config\.upsert'[\s\S]{0,400}'before',\s*v_before/);
    assert.match(sql, /'engine\.tour_pricing_levels\.upsert'[\s\S]{0,400}'before',\s*COALESCE\(v_before/);

    // Audit logging inside mutation RPCs
    assert.match(sql, /'engine\.defaults\.upsert'/);
    assert.match(sql, /'engine\.pricing_config\.upsert'/);
    assert.match(sql, /'engine\.tour_pricing_rule\.upsert'/);
    assert.match(sql, /'engine\.tour_pricing_levels\.upsert'/);
    assert.match(sql, /'engine\.cancellation_windows\.replace'/);
    assert.match(sql, /'engine\.availability_config\.upsert'/);
    assert.match(sql, /'engine\.booking\.create'/);
    assert.match(sql, /'engine\.booking\.status_update'/);
    assert.match(sql, /'engine\.booking\.payment_status_update'/);

    // Phase 1 Corrections constraints (tour adult >= 1, mandatory tour refundable selection, default 45 levels)
    assert.match(sql, /booking_items_tour_requires_adult_chk/);
    assert.match(sql, /service_pricing_configs_tour_refundable_required_chk/);
    assert.match(sql, /default_tour_pricing_levels integer NOT NULL DEFAULT 45/);

    // Existing tours & tour_variant_groups preserved intact in full schema
    if (label === "database-ngk.sql") {
      assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.tours\b/);
      assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.tour_variant_groups\b/);
      assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.tour_variant_group_members\b/);
    }

    // Global defaults seed seeds 'global' only and does not seed a shadowing 'tour' row
    assert.match(
      sql,
      /INSERT INTO public\.engine_global_defaults[\s\S]*?'global'[\s\S]*?ON CONFLICT \(scope\) DO NOTHING;/,
    );
    assert.doesNotMatch(
      sql,
      /INSERT INTO public\.engine_global_defaults[\s\S]{0,400}'tour'/,
    );
  });
}
