import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  buildBookingVoucherPayload,
  resolveBookingAndPaymentOutcome,
  resolveInitialStorefrontBookingStatus,
  resolveTourFulfillmentType,
} from "./payment-rules";
import {
  canTransitionBookingStatus,
  canTransitionPaymentStatus,
  isValidBookingReference,
} from "./state-machine";

const ROOT = process.cwd();

test("Phase 4 status matrix: instant + verified gateway payment → paid / confirmed + auto voucher", () => {
  const res = resolveBookingAndPaymentOutcome({
    paymentMethod: "gateway",
    paymentOutcome: "paid",
    fulfillmentType: "instant",
  });
  assert.equal(res.paymentStatus, "paid");
  assert.equal(res.bookingStatus, "confirmed");
  assert.equal(res.issueVoucher, true);
});

test("Phase 4 status matrix: ticket/pass required + verified payment → paid / processing (no auto voucher)", () => {
  const res = resolveBookingAndPaymentOutcome({
    paymentMethod: "gateway",
    paymentOutcome: "paid",
    fulfillmentType: "ticket_required",
  });
  assert.equal(res.paymentStatus, "paid");
  assert.equal(res.bookingStatus, "processing");
  assert.equal(res.issueVoucher, false);
});

test("Phase 4 status matrix: BNPL / bank transfer awaiting verification → pending / unconfirmed", () => {
  for (const method of ["bnpl", "bank_transfer"] as const) {
    const res = resolveBookingAndPaymentOutcome({
      paymentMethod: method,
      paymentOutcome: "pending",
      fulfillmentType: "instant",
    });
    assert.equal(res.paymentStatus, "pending");
    assert.equal(res.bookingStatus, "unconfirmed");
    assert.equal(res.issueVoucher, false);
  }
});

test("Phase 4 status matrix: bank payment verified by staff respects tour fulfillment requirement", () => {
  const instantRes = resolveBookingAndPaymentOutcome({
    paymentMethod: "bank_transfer",
    paymentOutcome: "paid",
    fulfillmentType: "instant",
  });
  assert.equal(instantRes.paymentStatus, "paid");
  assert.equal(instantRes.bookingStatus, "confirmed");
  assert.equal(instantRes.issueVoucher, true);

  const ticketRes = resolveBookingAndPaymentOutcome({
    paymentMethod: "bank_transfer",
    paymentOutcome: "paid",
    fulfillmentType: "ticket_required",
  });
  assert.equal(ticketRes.paymentStatus, "paid");
  assert.equal(ticketRes.bookingStatus, "processing");
  assert.equal(ticketRes.issueVoucher, false);
});

test("Phase 4 status matrix: failed and cancelled gateway outcomes handled safely", () => {
  const failed = resolveBookingAndPaymentOutcome({
    paymentMethod: "gateway",
    paymentOutcome: "failed",
    fulfillmentType: "instant",
  });
  assert.equal(failed.paymentStatus, "failed");
  assert.equal(failed.bookingStatus, "unconfirmed");
  assert.equal(failed.issueVoucher, false);

  const cancelled = resolveBookingAndPaymentOutcome({
    paymentMethod: "gateway",
    paymentOutcome: "cancelled",
    fulfillmentType: "instant",
  });
  assert.equal(cancelled.paymentStatus, "voided");
  assert.equal(cancelled.bookingStatus, "cancelled");
  assert.equal(cancelled.issueVoucher, false);
});

test("Initial storefront booking creation never marks a booking Paid from client input", () => {
  for (const method of ["gateway", "bnpl", "bank_transfer"] as const) {
    const initial = resolveInitialStorefrontBookingStatus(method);
    assert.equal(initial.paymentStatus, "pending");
    assert.equal(initial.bookingStatus, "unconfirmed");
    assert.equal(initial.issueVoucher, false);
  }
});

test("State machine supports independent unconfirmed & processing transitions", () => {
  assert.equal(canTransitionBookingStatus("unconfirmed", "confirmed"), true);
  assert.equal(canTransitionBookingStatus("unconfirmed", "processing"), true);
  assert.equal(canTransitionBookingStatus("processing", "confirmed"), true);
  assert.equal(canTransitionBookingStatus("processing", "cancelled"), true);
  assert.equal(canTransitionPaymentStatus("pending", "paid"), true);
  assert.equal(canTransitionPaymentStatus("pending", "failed"), true);
  assert.equal(canTransitionPaymentStatus("failed", "paid"), true);
});

test("Voucher builder preserves permanent NGK-YYYY-NNNNNN booking reference", () => {
  const ref = "NGK-2026-000042";
  assert.equal(isValidBookingReference(ref), true);
  const voucher = buildBookingVoucherPayload({
    bookingReference: ref,
    tourId: "11111111-1111-4111-8111-111111111111",
    tourTitle: "Bosphorus Private Yacht",
    serviceDate: "2026-07-15",
    leadGuestName: "Jane Agent",
    adults: 2,
    children: 1,
    infants: 0,
    extras: [{ id: "pickup", name: "Hotel Pickup", quantity: 1, totalMinor: 3500 }],
    currencyCode: "USD",
    totalMinor: 28500,
  });

  assert.equal(voucher.bookingReference, ref);
  assert.equal(voucher.voucherCode, `VCH-${ref}`);
  assert.equal(voucher.totalMinor, 28500);
  assert.equal(resolveTourFulfillmentType({ confirmationMode: "instant" }), "instant");
  assert.equal(
    resolveTourFulfillmentType({ confirmationMode: "on_request" }),
    "ticket_required",
  );
  assert.equal(
    resolveTourFulfillmentType({ requiresTicketPass: true }),
    "ticket_required",
  );
});

test("SQL schema & patch lock: Phase 4 constraints and audited SECURITY DEFINER payment outcome RPC", () => {
  for (const filename of ["database-ngk.sql", "database-ngk-patch.sql"]) {
    const sql = fs.readFileSync(path.join(ROOT, filename), "utf8");
    assert.ok(sql.includes("'unconfirmed'"), `${filename} must allow unconfirmed booking status`);
    assert.ok(sql.includes("'processing'"), `${filename} must allow processing booking status`);
    assert.ok(sql.includes("'voucher'"), `${filename} must allow voucher snapshot type`);
    assert.ok(
      sql.includes("CREATE OR REPLACE FUNCTION public.admin_record_booking_payment_outcome"),
      `${filename} must define admin_record_booking_payment_outcome`,
    );
    assert.ok(
      sql.includes("REVOKE ALL ON FUNCTION public.admin_record_booking_payment_outcome"),
      `${filename} must revoke PUBLIC execute on admin_record_booking_payment_outcome`,
    );
    assert.ok(
      sql.includes("'engine.booking.payment_outcome.recorded'"),
      `${filename} must write audit log on payment outcome recording`,
    );
  }
});

test("CMS navigation lock: Booking Engine hierarchy present and duplicate Settings item removed", () => {
  const nav = fs.readFileSync(
    path.join(ROOT, "src/components/cms/CmsDashboardShell.tsx"),
    "utf8",
  );

  // Dedicated main menu item + required submenu items (parent/child labels distinct)
  assert.ok(nav.includes("<span>Pricing &amp; Booking</span>"));
  assert.equal(nav.includes("<span>Booking Engine</span>"), false);
  assert.equal(nav.includes("Price &amp; Booking Engine"), false);
  assert.equal(nav.includes("General Settings"), false);
  assert.ok(nav.includes('label: "Dashboard"'));
  assert.ok(nav.includes('label: "Pricing Engine"'));
  assert.ok(nav.includes('label: "Bulk Price Editor"'));
  assert.ok(nav.includes('label: "Booking Engine"'));
  assert.ok(nav.includes('label: "Pricing & Availability Settings"'));
  assert.equal(nav.includes('return "Edit Tour";'), false);
  assert.ok(nav.includes('return "Tour Pricing & Availability";'));
  assert.ok(nav.includes("/cmsadmin/dashboard/settings/pricing-availability"));

  // Old duplicate removed from SETTINGS_SUBMENU
  const settingsSubmenuBlock = nav.slice(
    nav.indexOf("const SETTINGS_SUBMENU"),
    nav.indexOf("const PRICE_BOOKING_ENGINE_UPCOMING_SUBMENU"),
  );
  assert.equal(
    settingsSubmenuBlock.includes("pricing-availability"),
    false,
    "Pricing & Availability must not appear inside general SETTINGS_SUBMENU",
  );
});

test("Storefront booking actions enforce canViewStorefrontPrices and server-side revalidation", () => {
  const actions = fs.readFileSync(
    path.join(ROOT, "src/app/(public)/tours/booking-engine-actions.ts"),
    "utf8",
  );
  assert.ok(actions.includes("assertMfaSatisfied"));
  assert.ok(actions.includes("getVerifiedStorefrontUserContext"));
  assert.ok(actions.includes("canViewStorefrontPrices"));
  assert.ok(actions.includes("evaluateStorefrontTourViaScopedRpc"));
  assert.ok(actions.includes("resolveInitialStorefrontBookingStatus"));
  assert.ok(actions.includes("idempotencyKey"));
});
