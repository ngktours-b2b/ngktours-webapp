import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { BOOKING_STATUSES, PAYMENT_STATUSES } from "@/types/booking-engine";
import type { VerifiedStaffContext } from "@/types/rbac";
import {
  BOOKING_ENGINE_CAPABILITIES,
  BOOKING_PAYMENT_OUTCOME_MATRIX,
  BOOKING_STATUS_REFERENCE,
  BOOKING_WORKFLOW_STEPS,
  PAYMENT_STATUS_REFERENCE,
} from "@/lib/engines/booking-engine-overview";
import { canViewBookingEngine } from "@/lib/engines/permissions";

const ROOT = process.cwd();

function makeStaff(overrides: Partial<VerifiedStaffContext> = {}): VerifiedStaffContext {
  return {
    userId: "11111111-1111-4111-8111-111111111111",
    email: "staff@ngktours.com",
    fullName: "CMS Staff",
    accountType: "staff",
    status: "active",
    roleSlugs: ["staff"],
    permissions: [],
    ...overrides,
  };
}

describe("Phase 8 — Booking Engine RBAC", () => {
  it("denies null, inactive staff, non-staff accounts, and staff without booking/content permissions", () => {
    assert.equal(canViewBookingEngine(null), false);
    assert.equal(canViewBookingEngine(undefined), false);
    assert.equal(
      canViewBookingEngine({
        ...makeStaff({ permissions: ["tms.bookings.manage"] }),
        status: "suspended",
      } as unknown as VerifiedStaffContext),
      false,
    );
    assert.equal(
      canViewBookingEngine({
        ...makeStaff({ permissions: ["tms.bookings.manage"] }),
        accountType: "agent",
      } as unknown as VerifiedStaffContext),
      false,
    );
    assert.equal(
      canViewBookingEngine(makeStaff({ permissions: ["cms.media.manage"] })),
      false,
    );
  });

  it("allows super_admin, tms.bookings.manage, and cms.content.manage", () => {
    assert.equal(
      canViewBookingEngine(makeStaff({ roleSlugs: ["super_admin"], permissions: [] })),
      true,
    );
    assert.equal(
      canViewBookingEngine(makeStaff({ permissions: ["tms.bookings.manage"] })),
      true,
    );
    assert.equal(
      canViewBookingEngine(makeStaff({ permissions: ["cms.content.manage"] })),
      true,
    );
  });
});

describe("Phase 8 — Status reference, workflow & outcome matrix accuracy", () => {
  it("lists every exact BOOKING_STATUSES and PAYMENT_STATUSES constant without inventing or omitting statuses", () => {
    assert.deepEqual(
      BOOKING_STATUS_REFERENCE.map((s) => s.code),
      [...BOOKING_STATUSES],
    );
    assert.deepEqual(
      PAYMENT_STATUS_REFERENCE.map((s) => s.code),
      [...PAYMENT_STATUSES],
    );
  });

  it("reflects Phase 4/6 confirmation, fulfillment, and payment verification outcomes accurately", () => {
    const byId = new Map(BOOKING_PAYMENT_OUTCOME_MATRIX.map((r) => [r.id, r]));

    const instantPaid = byId.get("gateway-instant-paid");
    assert.ok(instantPaid);
    assert.equal(instantPaid.resultingPaymentStatus, "paid");
    assert.equal(instantPaid.resultingBookingStatus, "confirmed");
    assert.equal(instantPaid.issuesVoucher, true);

    const ticketPaid = byId.get("gateway-ticket-paid");
    assert.ok(ticketPaid);
    assert.equal(ticketPaid.resultingPaymentStatus, "paid");
    assert.equal(ticketPaid.resultingBookingStatus, "processing");
    assert.equal(ticketPaid.issuesVoucher, false);

    const bankPending = byId.get("bank-bnpl-pending");
    assert.ok(bankPending);
    assert.equal(bankPending.resultingPaymentStatus, "pending");
    assert.equal(bankPending.resultingBookingStatus, "unconfirmed");
    assert.equal(bankPending.issuesVoucher, false);

    const bankInstant = byId.get("bank-verified-instant");
    assert.ok(bankInstant);
    assert.equal(bankInstant.resultingPaymentStatus, "paid");
    assert.equal(bankInstant.resultingBookingStatus, "confirmed");
    assert.equal(bankInstant.issuesVoucher, true);

    const bankTicket = byId.get("bank-verified-ticket");
    assert.ok(bankTicket);
    assert.equal(bankTicket.resultingPaymentStatus, "paid");
    assert.equal(bankTicket.resultingBookingStatus, "processing");
    assert.equal(bankTicket.issuesVoucher, false);
  });

  it("documents the 7-step lifecycle and clearly separates implemented vs planned capabilities", () => {
    assert.equal(BOOKING_WORKFLOW_STEPS.length, 7);
    const implemented = BOOKING_ENGINE_CAPABILITIES.filter(
      (c) => c.status === "implemented",
    ).map((c) => c.id);
    const planned = BOOKING_ENGINE_CAPABILITIES.filter(
      (c) => c.status === "planned",
    ).map((c) => c.id);

    assert.ok(implemented.includes("tour-storefront-booking"));
    assert.ok(implemented.includes("immutable-snapshots"));
    assert.ok(implemented.includes("staff-payment-verification"));
    assert.ok(planned.includes("payment-gateway-webhooks"));
    assert.ok(planned.includes("tms-operations-console"));
    assert.ok(planned.includes("other-service-categories"));
  });
});

describe("Phase 8 — Route, navigation & security wiring", () => {
  it("wires Booking Engine into CmsDashboardShell navigation and header title", () => {
    const shell = fs.readFileSync(
      path.join(ROOT, "src/components/cms/CmsDashboardShell.tsx"),
      "utf8",
    );
    assert.match(shell, /href:\s*"\/cmsadmin\/dashboard\/pricing-booking\/booking-engine"/);
    assert.match(shell, /pathname\.startsWith\("\/cmsadmin\/dashboard\/pricing-booking\/booking-engine"\)/);
  });

  it("enforces server-side auth & RBAC on the Booking Engine page without service_role", () => {
    const pageSrc = fs.readFileSync(
      path.join(ROOT, "src/app/cmsadmin/dashboard/pricing-booking/booking-engine/page.tsx"),
      "utf8",
    );
    const loaderSrc = fs.readFileSync(
      path.join(ROOT, "src/lib/engines/booking-engine-loader.ts"),
      "utf8",
    );
    const clientSrc = fs.readFileSync(
      path.join(ROOT, "src/components/cms/BookingEngineClient.tsx"),
      "utf8",
    );

    assert.match(pageSrc, /getCachedVerifiedCmsContext/);
    assert.match(pageSrc, /canViewBookingEngine/);
    assert.match(pageSrc, /Permission Required/);
    assert.doesNotMatch(pageSrc, /createSupabaseAdminClient/);

    assert.match(loaderSrc, /import "server-only"/);
    assert.match(loaderSrc, /loadPricingAvailabilitySettings/);
    assert.doesNotMatch(loaderSrc, /createSupabaseAdminClient/);

    assert.match(clientSrc, /\/cmsadmin\/dashboard\/settings\/pricing-availability/);
    assert.match(clientSrc, /\/cmsadmin\/dashboard\/pricing-booking\/pricing-engine/);
  });
});
