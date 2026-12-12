import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { BOOKING_STATUSES } from "@/types/booking-engine";
import {
  extractCountOrNull,
  getBookingStatusMeta,
  getPaymentStatusMeta,
  getRangeStartIso,
  parseBookingDashboardRange,
  PENDING_BOOKING_STATUSES,
} from "@/lib/engines/booking-dashboard";

const ROOT = process.cwd();

test("parseBookingDashboardRange accepts valid ranges and defaults to 30d", () => {
  assert.equal(parseBookingDashboardRange("7d"), "7d");
  assert.equal(parseBookingDashboardRange("30d"), "30d");
  assert.equal(parseBookingDashboardRange("90d"), "90d");
  assert.equal(parseBookingDashboardRange("all"), "all");
  assert.equal(parseBookingDashboardRange(["7d", "90d"]), "7d");
  assert.equal(parseBookingDashboardRange(undefined), "30d");
  assert.equal(parseBookingDashboardRange("invalid"), "30d");
});

test("getRangeStartIso returns null for all and accurate UTC offset for bounded ranges", () => {
  const fixedNow = new Date("2026-12-11T12:00:00.000Z");
  assert.equal(getRangeStartIso("all", fixedNow), null);
  assert.equal(getRangeStartIso("7d", fixedNow), "2026-12-04T12:00:00.000Z");
  assert.equal(getRangeStartIso("30d", fixedNow), "2026-11-11T12:00:00.000Z");
  assert.equal(getRangeStartIso("90d", fixedNow), "2026-09-12T12:00:00.000Z");
});

test("extractCountOrNull never masks failed queries as zero", () => {
  assert.equal(extractCountOrNull({ count: 0, error: null }), 0);
  assert.equal(extractCountOrNull({ count: 42, error: null }), 42);
  assert.equal(
    extractCountOrNull({ count: 0, error: { code: "42501", message: "forbidden" } }),
    null,
  );
  assert.equal(extractCountOrNull({ count: null, error: null }), null);
});

test("PENDING_BOOKING_STATUSES uses only existing BOOKING_STATUSES values", () => {
  const validSet = new Set<string>(BOOKING_STATUSES);
  for (const status of PENDING_BOOKING_STATUSES) {
    assert.ok(validSet.has(status), `Unknown booking status: ${status}`);
  }
});

test("status badge helpers handle known and unknown statuses safely", () => {
  assert.equal(getBookingStatusMeta("confirmed").label, "Confirmed");
  assert.equal(getBookingStatusMeta("processing").label, "Processing");
  assert.equal(getPaymentStatusMeta("pending").label, "Pending");
  assert.equal(getPaymentStatusMeta("paid").label, "Paid");
  assert.equal(getBookingStatusMeta("custom_unknown").label, "custom_unknown");
});

test("booking dashboard loader enforces RLS session client and avoids PII / service_role", () => {
  const loaderSrc = fs.readFileSync(
    path.join(ROOT, "src/lib/engines/booking-dashboard-loader.ts"),
    "utf8",
  );
  assert.ok(!loaderSrc.includes("createSupabaseAdminClient"));
  assert.ok(!loaderSrc.includes("SUPABASE_SERVICE_ROLE_KEY"));
  assert.ok(!loaderSrc.includes("lead_guest_email"));
  assert.ok(!loaderSrc.includes("lead_guest_phone"));
  assert.ok(!loaderSrc.includes("special_requests"));
});

test("Booking Engine Dashboard route and sidebar navigation are wired and RBAC-gated", () => {
  const shellSrc = fs.readFileSync(
    path.join(ROOT, "src/components/cms/CmsDashboardShell.tsx"),
    "utf8",
  );
  assert.match(
    shellSrc,
    /href:\s*"\/cmsadmin\/dashboard\/pricing-booking\/dashboard"/,
  );
  assert.match(
    shellSrc,
    /pathname\.startsWith\("\/cmsadmin\/dashboard\/pricing-booking\/dashboard"\)/,
  );

  const pageSrc = fs.readFileSync(
    path.join(
      ROOT,
      "src/app/cmsadmin/dashboard/pricing-booking/dashboard/page.tsx",
    ),
    "utf8",
  );
  assert.ok(pageSrc.includes("canReadAllBookings(staff)"));
  assert.ok(pageSrc.includes("getCachedSupabaseServerClient()"));
});
