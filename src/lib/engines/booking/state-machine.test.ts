import assert from "node:assert/strict";
import test from "node:test";
import {
  buildPolicySnapshotPayload,
  canTransitionBookingStatus,
  canTransitionPaymentStatus,
  isValidBookingReference,
} from "@/lib/engines/booking/state-machine";

test("isValidBookingReference validates permanent NGK-YYYY-NNNNNN references", () => {
  assert.equal(isValidBookingReference("NGK-2026-100001"), true);
  assert.equal(isValidBookingReference("NGK-2026-1234567"), true);
  assert.equal(isValidBookingReference("NGK-26-100001"), false);
  assert.equal(isValidBookingReference("BK-100001"), false);
});

test("bookingStatus and paymentStatus transition independently", () => {
  // Valid booking lifecycle transitions
  assert.equal(canTransitionBookingStatus("draft", "pending_confirmation"), true);
  assert.equal(canTransitionBookingStatus("pending_confirmation", "confirmed"), true);
  assert.equal(canTransitionBookingStatus("confirmed", "completed"), true);
  assert.equal(canTransitionBookingStatus("confirmed", "cancelled"), true);

  // Terminal booking states cannot transition further
  assert.equal(canTransitionBookingStatus("cancelled", "confirmed"), false);
  assert.equal(canTransitionBookingStatus("completed", "cancelled"), false);
  assert.equal(canTransitionBookingStatus("confirmed", "confirmed"), false);

  // Independent payment lifecycle transitions
  assert.equal(canTransitionPaymentStatus("unpaid", "authorized"), true);
  assert.equal(canTransitionPaymentStatus("unpaid", "paid"), true);
  assert.equal(canTransitionPaymentStatus("paid", "partially_refunded"), true);
  assert.equal(canTransitionPaymentStatus("partially_refunded", "refunded"), true);
  assert.equal(canTransitionPaymentStatus("refunded", "paid"), false);
  assert.equal(canTransitionPaymentStatus("voided", "paid"), false);
});

test("buildPolicySnapshotPayload creates self-contained immutable cancellation policy snapshot", () => {
  const snap = buildPolicySnapshotPayload({
    cancellationPolicyId: "pol-1",
    policySlug: "free-24h",
    policyName: "Free cancellation 24h",
    freeCancelHours: 24,
    isRefundable: true,
    summary: "Full refund up to 24 hours before start.",
    capturedAt: "2026-12-10T10:00:00.000Z",
  });

  assert.equal(snap.schemaVersion, 1);
  assert.equal(snap.cancellationPolicyId, "pol-1");
  assert.equal(snap.freeCancelHours, 24);
  assert.equal(snap.isRefundable, true);
  assert.equal(snap.capturedAt, "2026-12-10T10:00:00.000Z");
});
