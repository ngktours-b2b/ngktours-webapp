"use client";

import Link from "next/link";
import { MaterialIcon } from "@/components/ui/MaterialIcon";
import {
  BOOKING_ENGINE_CAPABILITIES,
  BOOKING_PAYMENT_OUTCOME_MATRIX,
  BOOKING_STATUS_REFERENCE,
  BOOKING_WORKFLOW_STEPS,
  PAYMENT_STATUS_REFERENCE,
  type BookingEngineOverviewData,
} from "@/lib/engines/booking-engine-overview";

interface BookingEngineClientProps {
  initialData: BookingEngineOverviewData;
}

function formatCancellationCharge(
  chargeType: "percentage" | "fixed_amount",
  chargePercentageBps: number | null,
  chargeFixedMinor: number | null,
  currencyCode: string | null,
): string {
  if (chargeType === "percentage" && chargePercentageBps !== null) {
    const pct = (chargePercentageBps / 100).toFixed(
      chargePercentageBps % 100 === 0 ? 0 : 2,
    );
    return `${pct}% fee`;
  }
  if (chargeType === "fixed_amount" && chargeFixedMinor !== null) {
    return `${currencyCode ?? "USD"} ${(chargeFixedMinor / 100).toFixed(2)} fee`;
  }
  return "Configured fee";
}

export function BookingEngineClient({ initialData }: BookingEngineClientProps) {
  const {
    globalDefaults,
    globalCancellationWindows,
    serviceCancellationOverrideCount,
    permissions,
  } = initialData;

  const implementedCount = BOOKING_ENGINE_CAPABILITIES.filter(
    (c) => c.status === "implemented",
  ).length;

  return (
    <div className="space-y-6">
      {/* Header & Quick Links */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Booking Engine
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Management overview of the shared Booking Engine workflow,
            independent booking and payment statuses, confirmation rules,
            cancellation snapshots, and voucher issuance.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {permissions.canManageGlobalDefaults ? (
            <Link
              href="/cmsadmin/dashboard/settings/pricing-availability"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 shadow-xs transition hover:bg-slate-50"
            >
              <MaterialIcon name="tune" className="text-[18px]" />
              <span>Global Defaults</span>
            </Link>
          ) : null}

          {permissions.canViewPricingEngine ? (
            <Link
              href="/cmsadmin/dashboard/pricing-booking/pricing-engine"
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-sm font-medium text-white shadow-xs transition hover:bg-blue-700"
            >
              <MaterialIcon name="calculate" className="text-[18px]" />
              <span>Pricing Engine</span>
            </Link>
          ) : null}
        </div>
      </div>

      {/* Migration pending / error alerts */}
      {initialData.migrationPending ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <strong>Database patch pending:</strong> Apply{" "}
          <code className="font-mono text-xs">database-ngk-patch.sql</code> in
          the Supabase SQL Editor to enable live Booking Engine tables,
          sequences, and RPCs.
        </div>
      ) : null}

      {initialData.loadError ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900">
          {initialData.loadError}
        </div>
      ) : null}

      {/* Capabilities: Implemented vs Planned */}
      <section aria-label="Booking Engine capabilities">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-500">
            Booking Engine Capabilities
          </h2>
          <span className="text-xs text-slate-500">
            {implementedCount} of {BOOKING_ENGINE_CAPABILITIES.length}{" "}
            capabilities implemented
          </span>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {BOOKING_ENGINE_CAPABILITIES.map((cap) => {
            const isImplemented = cap.status === "implemented";
            return (
              <div
                key={cap.id}
                className={`rounded-xl border p-4 shadow-xs ${
                  isImplemented
                    ? "border-blue-200 bg-white"
                    : "border-slate-200 bg-slate-50/70"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span
                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                        isImplemented
                          ? "bg-blue-50 text-blue-600"
                          : "bg-slate-200/70 text-slate-500"
                      }`}
                    >
                      <MaterialIcon name={cap.icon} className="text-[18px]" />
                    </span>
                    <h3 className="text-sm font-semibold text-slate-900">
                      {cap.title}
                    </h3>
                  </div>
                  {isImplemented ? (
                    <span className="shrink-0 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 ring-1 ring-emerald-200">
                      Implemented
                    </span>
                  ) : (
                    <span className="shrink-0 rounded-full bg-slate-200/80 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                      Planned
                    </span>
                  )}
                </div>
                <p className="mt-2.5 text-xs leading-relaxed text-slate-600">
                  {cap.description}
                </p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Active Global Booking Defaults & Cancellation / Voucher Integration */}
      <section
        aria-label="Global booking configuration and cancellation snapshots"
        className="grid gap-4 lg:grid-cols-3"
      >
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-2">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Active Global Booking &amp; Cancellation Configuration
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Live values from{" "}
                <code className="font-mono">engine_global_defaults</code> and{" "}
                <code className="font-mono">cancellation_policy_windows</code>.
              </p>
            </div>
            {permissions.canManageGlobalDefaults ? (
              <Link
                href="/cmsadmin/dashboard/settings/pricing-availability"
                className="text-xs font-semibold text-blue-600 hover:text-blue-700"
              >
                Configure Global Defaults →
              </Link>
            ) : null}
          </div>

          <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
            <div className="rounded-lg border border-slate-100 bg-slate-50/70 p-3">
              <dt className="text-[11px] font-medium uppercase tracking-wide text-slate-500">
                Default Confirmation
              </dt>
              <dd className="mt-1 text-sm font-semibold text-slate-900">
                {globalDefaults.defaultConfirmationMode === "instant"
                  ? "Instant"
                  : "On Request"}
              </dd>
            </div>

            <div className="rounded-lg border border-slate-100 bg-slate-50/70 p-3">
              <dt className="text-[11px] font-medium uppercase tracking-wide text-slate-500">
                Cutoff / Hold Window
              </dt>
              <dd className="mt-1 text-sm font-semibold text-slate-900">
                {globalDefaults.defaultCutoffHours}h cutoff ·{" "}
                {globalDefaults.defaultHoldMinutes}m hold
              </dd>
            </div>

            <div className="rounded-lg border border-slate-100 bg-slate-50/70 p-3">
              <dt className="text-[11px] font-medium uppercase tracking-wide text-slate-500">
                Refundable Default
              </dt>
              <dd className="mt-1 text-sm font-semibold text-slate-900">
                {globalDefaults.defaultIsRefundable
                  ? "Refundable"
                  : "Non-refundable"}
              </dd>
            </div>

            <div className="rounded-lg border border-slate-100 bg-slate-50/70 p-3">
              <dt className="text-[11px] font-medium uppercase tracking-wide text-slate-500">
                Base Currency / TZ
              </dt>
              <dd className="mt-1 text-sm font-semibold text-slate-900">
                {globalDefaults.baseCurrency} · {globalDefaults.defaultTimezone}
              </dd>
            </div>

            <div className="rounded-lg border border-slate-100 bg-slate-50/70 p-3">
              <dt className="text-[11px] font-medium uppercase tracking-wide text-slate-500">
                Global Cancel Windows
              </dt>
              <dd className="mt-1 text-sm font-semibold text-slate-900">
                {globalCancellationWindows.length}{" "}
                {globalCancellationWindows.length === 1 ? "window" : "windows"}
              </dd>
            </div>

            <div className="rounded-lg border border-slate-100 bg-slate-50/70 p-3">
              <dt className="text-[11px] font-medium uppercase tracking-wide text-slate-500">
                Service Cancel Overrides
              </dt>
              <dd className="mt-1 text-sm font-semibold text-slate-900">
                {serviceCancellationOverrideCount}{" "}
                {serviceCancellationOverrideCount === 1 ? "window" : "windows"}
              </dd>
            </div>
          </dl>

          {globalCancellationWindows.length > 0 ? (
            <div className="mt-4 rounded-lg border border-slate-100 bg-slate-50/60 p-3">
              <div className="text-xs font-semibold text-slate-700">
                Active Global Cancellation Windows
              </div>
              <ul className="mt-2 space-y-1 text-xs text-slate-600">
                {globalCancellationWindows.map((win) => (
                  <li
                    key={win.id}
                    className="flex flex-wrap items-center justify-between gap-2"
                  >
                    <span>
                      Within <strong>{win.hoursBeforeStart}h</strong> of start —{" "}
                      {formatCancellationCharge(
                        win.chargeType,
                        win.chargePercentageBps,
                        win.chargeFixedMinor,
                        win.currencyCode,
                      )}
                    </span>
                    {win.description ? (
                      <span className="text-slate-500">{win.description}</span>
                    ) : null}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <h2 className="text-base font-semibold text-slate-900">
            Cancellation &amp; Voucher Snapshots
          </h2>
          <ul className="mt-3 space-y-2.5 text-xs leading-relaxed text-slate-600">
            <li className="flex items-start gap-2">
              <MaterialIcon
                name="lock"
                className="mt-0.5 text-[16px] text-emerald-600"
              />
              <span>
                <strong className="text-slate-800">
                  Immutable Policy Snapshots:
                </strong>{" "}
                Every booking stores its resolved global or service-override
                cancellation windows in{" "}
                <code className="font-mono">booking_snapshots</code> so later
                CMS edits never alter existing bookings.
              </span>
            </li>
            <li className="flex items-start gap-2">
              <MaterialIcon
                name="confirmation_number"
                className="mt-0.5 text-[16px] text-blue-600"
              />
              <span>
                <strong className="text-slate-800">Voucher Snapshots:</strong>{" "}
                Eligible instant-confirmed Paid bookings receive an immutable{" "}
                <code className="font-mono">voucher</code> snapshot (
                <code className="font-mono">VCH-NGK-YYYY-NNNNNN</code>) tied
                to the permanent booking reference.
              </span>
            </li>
            <li className="flex items-start gap-2">
              <MaterialIcon
                name="verified_user"
                className="mt-0.5 text-[16px] text-slate-500"
              />
              <span>
                <strong className="text-slate-800">
                  Staff Payment Verification:
                </strong>{" "}
                Bank transfers and BNPL bookings remain{" "}
                <strong>Pending / Unconfirmed</strong> until verified via{" "}
                <code className="font-mono">
                  admin_record_booking_payment_outcome
                </code>
                .
              </span>
            </li>
          </ul>
        </div>
      </section>

      {/* Booking Workflow Lifecycle */}
      <section
        aria-label="Booking lifecycle workflow"
        className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
      >
        <div className="mb-4">
          <h2 className="text-base font-semibold text-slate-900">
            Booking Lifecycle Workflow
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            End-to-end server-side execution sequence implemented across Phases
            1–6.
          </p>
        </div>

        <ol className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
          {BOOKING_WORKFLOW_STEPS.map((item) => (
            <li
              key={item.step}
              className="flex flex-col justify-between rounded-lg border border-slate-200/80 bg-slate-50/50 p-3.5"
            >
              <div>
                <div className="flex items-center gap-2">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-blue-600 text-xs font-bold text-white">
                    {item.step}
                  </span>
                  <h3 className="text-sm font-semibold text-slate-900">
                    {item.title}
                  </h3>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-slate-600">
                  {item.description}
                </p>
              </div>
              <div className="mt-2.5 border-t border-slate-200/70 pt-2 font-mono text-[11px] text-slate-500">
                {item.implementationRef}
              </div>
            </li>
          ))}
        </ol>
      </section>

      {/* Confirmation & Payment Outcome Matrix */}
      <section
        aria-label="Confirmation, payment verification, and fulfillment rules"
        className="rounded-xl border border-slate-200 bg-white shadow-xs"
      >
        <div className="border-b border-slate-200 p-5">
          <h2 className="text-base font-semibold text-slate-900">
            Confirmation, Fulfillment &amp; Payment Verification Rules
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Payment completion and booking confirmation are strictly
            independent. Outcomes below are derived directly from{" "}
            <code className="font-mono">resolveBookingAndPaymentOutcome</code>.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
            <thead className="bg-slate-50 font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-5 py-3">Scenario</th>
                <th className="px-4 py-3">Method / Fulfillment</th>
                <th className="px-4 py-3">Payment Status</th>
                <th className="px-4 py-3">Booking Status</th>
                <th className="px-4 py-3">Auto Voucher</th>
                <th className="px-5 py-3">Notes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white text-slate-700">
              {BOOKING_PAYMENT_OUTCOME_MATRIX.map((row) => (
                <tr key={row.id} className="hover:bg-slate-50/70">
                  <td className="px-5 py-3 font-medium text-slate-900">
                    {row.scenario}
                  </td>
                  <td className="px-4 py-3">
                    <div>{row.paymentMethodLabel}</div>
                    <div className="text-[11px] text-slate-500">
                      {row.fulfillmentLabel}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <span className="inline-flex rounded-full bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-800">
                      {row.resultingPaymentStatus}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <span className="inline-flex rounded-full bg-blue-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-blue-800">
                      {row.resultingBookingStatus}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    {row.issuesVoucher ? (
                      <span className="font-semibold text-emerald-700">
                        Yes
                      </span>
                    ) : (
                      <span className="text-slate-400">No</span>
                    )}
                  </td>
                  <td className="px-5 py-3 text-slate-600">{row.notes}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Independent Status Reference: Booking Status vs Payment Status */}
      <section
        aria-label="Booking and payment status reference"
        className="grid gap-4 lg:grid-cols-2"
      >
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900">
              Booking Statuses ({BOOKING_STATUS_REFERENCE.length})
            </h2>
            <span className="font-mono text-[11px] text-slate-500">
              bookings.booking_status
            </span>
          </div>
          <ul className="mt-3 divide-y divide-slate-100">
            {BOOKING_STATUS_REFERENCE.map((st) => (
              <li key={st.code} className="py-2.5 first:pt-0 last:pb-0">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-slate-900">
                      {st.code}
                    </span>
                    <span className="text-xs text-slate-500">{st.label}</span>
                  </div>
                  {st.isTerminal ? (
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium uppercase text-slate-500">
                      Terminal
                    </span>
                  ) : null}
                </div>
                <p className="mt-1 text-xs text-slate-600">{st.description}</p>
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900">
              Payment Statuses ({PAYMENT_STATUS_REFERENCE.length})
            </h2>
            <span className="font-mono text-[11px] text-slate-500">
              bookings.payment_status
            </span>
          </div>
          <ul className="mt-3 divide-y divide-slate-100">
            {PAYMENT_STATUS_REFERENCE.map((st) => (
              <li key={st.code} className="py-2.5 first:pt-0 last:pb-0">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-slate-900">
                      {st.code}
                    </span>
                    <span className="text-xs text-slate-500">{st.label}</span>
                  </div>
                  {st.isTerminal ? (
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium uppercase text-slate-500">
                      Terminal
                    </span>
                  ) : null}
                </div>
                <p className="mt-1 text-xs text-slate-600">{st.description}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>
    </div>
  );
}
