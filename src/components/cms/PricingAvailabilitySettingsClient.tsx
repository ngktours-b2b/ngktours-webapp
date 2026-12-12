"use client";

import { useState, useTransition } from "react";
import { MaterialIcon } from "@/components/ui/MaterialIcon";
import {
  saveGeneralAvailabilitySettingsAction,
  saveGeneralPricingSettingsAction,
} from "@/app/cmsadmin/dashboard/settings/pricing-availability/actions";
import type { PricingAvailabilitySettingsState } from "@/lib/engines/settings-loader";
import { COMMON_TIMEZONES } from "@/lib/engines/settings-validation";
import type {
  CancellationChargeType,
  EngineConfirmationMode,
  GlobalAvailabilityDefaultsPayload,
  GlobalAvailabilityPeriodRule,
  GlobalAvailabilityPeriodStatus,
  GlobalDateRangeClosureRule,
  GlobalDiscountDefaults,
  GlobalPriceAdjustmentRule,
  GlobalRecurringAvailabilityRule,
  UpsertCancellationPolicyWindowInput,
} from "@/types/booking-engine";

interface Props {
  initialState: PricingAvailabilitySettingsState;
}

type ActiveTab = "pricing" | "availability" | "audit";

const WEEKDAY_OPTIONS: ReadonlyArray<{ value: number; short: string; label: string }> = [
  { value: 1, short: "Mon", label: "Monday" },
  { value: 2, short: "Tue", label: "Tuesday" },
  { value: 3, short: "Wed", label: "Wednesday" },
  { value: 4, short: "Thu", label: "Thursday" },
  { value: 5, short: "Fri", label: "Friday" },
  { value: 6, short: "Sat", label: "Saturday" },
  { value: 7, short: "Sun", label: "Sunday" },
];

const MONTH_OPTIONS: ReadonlyArray<{ value: number; short: string; label: string }> = [
  { value: 1, short: "Jan", label: "January" },
  { value: 2, short: "Feb", label: "February" },
  { value: 3, short: "Mar", label: "March" },
  { value: 4, short: "Apr", label: "April" },
  { value: 5, short: "May", label: "May" },
  { value: 6, short: "Jun", label: "June" },
  { value: 7, short: "Jul", label: "July" },
  { value: 8, short: "Aug", label: "August" },
  { value: 9, short: "Sep", label: "September" },
  { value: 10, short: "Oct", label: "October" },
  { value: 11, short: "Nov", label: "November" },
  { value: 12, short: "Dec", label: "December" },
];

function toggleIntInList(list: number[], value: number): number[] {
  return list.includes(value)
    ? list.filter((item) => item !== value)
    : [...list, value].sort((a, b) => a - b);
}

function bpsToPercent(bps: number | null | undefined): string {
  if (bps === null || bps === undefined || !Number.isFinite(bps)) return "0";
  return (bps / 100).toString();
}

function percentToBps(input: string): number {
  const num = Number(input);
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.round(num * 100);
}

function minorToMajor(minor: number | null | undefined): string {
  if (minor === null || minor === undefined || !Number.isFinite(minor)) return "0";
  return (minor / 100).toFixed(2);
}

function majorToMinor(input: string): number {
  const num = Number(input);
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.round(num * 100);
}

function createId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export function PricingAvailabilitySettingsClient({ initialState }: Props) {
  const [activeTab, setActiveTab] = useState<ActiveTab>("pricing");
  const [isPending, startTransition] = useTransition();

  const [migrationPending, setMigrationPending] = useState(
    initialState.migrationPending
  );
  const [currencies] = useState(initialState.currencies);
  const [auditLogs, setAuditLogs] = useState(initialState.recentAuditLogs);
  const [expandedAuditId, setExpandedAuditId] = useState<string | null>(null);

  // Feedback state
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // --- Pricing state ---
  const [baseCurrency, setBaseCurrency] = useState(
    initialState.globalDefaults.baseCurrency || "USD"
  );
  const [defaultTourPricingLevels, setDefaultTourPricingLevels] = useState(
    initialState.globalDefaults.defaultTourPricingLevels
  );
  const [defaultTaxRatePercent, setDefaultTaxRatePercent] = useState(
    bpsToPercent(initialState.globalDefaults.defaultTaxRateBps)
  );
  const [taxInclusive, setTaxInclusive] = useState(
    initialState.globalDefaults.taxInclusive
  );
  const [defaultHoldMinutes, setDefaultHoldMinutes] = useState(
    initialState.globalDefaults.defaultHoldMinutes
  );
  const [defaultConfirmationMode, setDefaultConfirmationMode] =
    useState<EngineConfirmationMode>(
      initialState.globalDefaults.defaultConfirmationMode
    );
  const [defaultIsRefundable, setDefaultIsRefundable] = useState(
    initialState.globalDefaults.defaultIsRefundable
  );
  const [priceAdjustments, setPriceAdjustments] = useState<
    GlobalPriceAdjustmentRule[]
  >(initialState.pricingDefaults.priceAdjustments);
  const [discounts, setDiscounts] = useState<GlobalDiscountDefaults>(
    initialState.pricingDefaults.discounts
  );
  const [cancellationWindows, setCancellationWindows] = useState<
    UpsertCancellationPolicyWindowInput[]
  >(
    initialState.cancellationWindows.map((win) => ({
      hoursBeforeStart: win.hoursBeforeStart,
      chargeType: win.chargeType,
      chargePercentageBps: win.chargePercentageBps,
      chargeFixedMinor: win.chargeFixedMinor,
      currencyCode: win.currencyCode,
      description: win.description,
      sortOrder: win.sortOrder,
      isActive: win.isActive,
    }))
  );

  // --- Availability state ---
  const [defaultCutoffHours, setDefaultCutoffHours] = useState(
    initialState.globalDefaults.defaultCutoffHours
  );
  const [defaultTimezone, setDefaultTimezone] = useState(
    initialState.globalDefaults.defaultTimezone || "UTC"
  );
  const [availabilityDefaults, setAvailabilityDefaults] =
    useState<GlobalAvailabilityDefaultsPayload>(
      initialState.availabilityDefaults
    );

  function syncFromState(next: PricingAvailabilitySettingsState) {
    setMigrationPending(next.migrationPending);
    setAuditLogs(next.recentAuditLogs);
    setBaseCurrency(next.globalDefaults.baseCurrency || "USD");
    setDefaultTourPricingLevels(next.globalDefaults.defaultTourPricingLevels);
    setDefaultTaxRatePercent(bpsToPercent(next.globalDefaults.defaultTaxRateBps));
    setTaxInclusive(next.globalDefaults.taxInclusive);
    setDefaultHoldMinutes(next.globalDefaults.defaultHoldMinutes);
    setDefaultConfirmationMode(next.globalDefaults.defaultConfirmationMode);
    setDefaultIsRefundable(next.globalDefaults.defaultIsRefundable);
    setPriceAdjustments(next.pricingDefaults.priceAdjustments);
    setDiscounts(next.pricingDefaults.discounts);
    setCancellationWindows(
      next.cancellationWindows.map((win) => ({
        hoursBeforeStart: win.hoursBeforeStart,
        chargeType: win.chargeType,
        chargePercentageBps: win.chargePercentageBps,
        chargeFixedMinor: win.chargeFixedMinor,
        currencyCode: win.currencyCode,
        description: win.description,
        sortOrder: win.sortOrder,
        isActive: win.isActive,
      }))
    );
    setDefaultCutoffHours(next.globalDefaults.defaultCutoffHours);
    setDefaultTimezone(next.globalDefaults.defaultTimezone || "UTC");
    setAvailabilityDefaults(next.availabilityDefaults);
  }

  function handleSavePricing() {
    setFeedback(null);
    startTransition(async () => {
      const result = await saveGeneralPricingSettingsAction({
        baseCurrency,
        defaultTourPricingLevels: Number(defaultTourPricingLevels),
        defaultTaxRateBps: percentToBps(defaultTaxRatePercent),
        taxInclusive,
        defaultHoldMinutes: Number(defaultHoldMinutes),
        defaultConfirmationMode,
        defaultIsRefundable,
        pricingDefaults: {
          priceAdjustments,
          discounts,
        },
        cancellationWindows,
      });

      if (!result.ok) {
        setFeedback({
          type: "error",
          text: result.error ?? "Failed to save general pricing settings.",
        });
        return;
      }

      if (result.state) {
        syncFromState(result.state);
      }
      setFeedback({
        type: "success",
        text: result.message ?? "General pricing settings saved.",
      });
    });
  }

  function handleSaveAvailability() {
    setFeedback(null);
    startTransition(async () => {
      const result = await saveGeneralAvailabilitySettingsAction({
        defaultCutoffHours: Number(defaultCutoffHours),
        defaultTimezone,
        availabilityDefaults,
      });

      if (!result.ok) {
        setFeedback({
          type: "error",
          text: result.error ?? "Failed to save general availability settings.",
        });
        return;
      }

      if (result.state) {
        syncFromState(result.state);
      }
      setFeedback({
        type: "success",
        text: result.message ?? "General availability settings saved.",
      });
    });
  }

  // --- Cancellation Window helpers ---
  function addCancellationWindow() {
    setCancellationWindows((prev) => [
      ...prev,
      {
        hoursBeforeStart: prev.length === 0 ? 24 : 48,
        chargeType: "percentage",
        chargePercentageBps: 5000,
        chargeFixedMinor: null,
        currencyCode: null,
        description: "",
        sortOrder: (prev.length + 1) * 10,
        isActive: true,
      },
    ]);
  }

  function updateCancellationWindow(
    index: number,
    patch: Partial<UpsertCancellationPolicyWindowInput>
  ) {
    setCancellationWindows((prev) =>
      prev.map((item, i) => (i === index ? { ...item, ...patch } : item))
    );
  }

  function removeCancellationWindow(index: number) {
    setCancellationWindows((prev) => prev.filter((_, i) => i !== index));
  }

  // --- Price Adjustment helpers ---
  function addPriceAdjustment(kind: "peak_day" | "seasonal") {
    setPriceAdjustments((prev) => [
      ...prev,
      {
        id: createId("adj"),
        name: kind === "peak_day" ? "Weekend Peak Surcharge" : "High Season Adjustment",
        kind,
        valueType: "percentage",
        direction: "increase",
        percentageBps: 1000,
        fixedAmountMinor: null,
        startDate: null,
        endDate: null,
        weekdays: kind === "peak_day" ? [5, 6] : [],
        months: [],
        isActive: true,
      },
    ]);
  }

  function updatePriceAdjustment(
    index: number,
    patch: Partial<GlobalPriceAdjustmentRule>
  ) {
    setPriceAdjustments((prev) =>
      prev.map((item, i) => (i === index ? { ...item, ...patch } : item))
    );
  }

  function removePriceAdjustment(index: number) {
    setPriceAdjustments((prev) => prev.filter((_, i) => i !== index));
  }

  // --- Availability Rule helpers ---
  function addPeriodRule(status: GlobalAvailabilityPeriodStatus) {
    const today = new Date().toISOString().slice(0, 10);
    setAvailabilityDefaults((prev) => ({
      ...prev,
      periodRules: [
        ...prev.periodRules,
        {
          id: createId("period"),
          label: status === "open" ? "Seasonal Open Period" : "Closed Period",
          status,
          startDate: today,
          endDate: today,
          isActive: true,
        },
      ],
    }));
  }

  function updatePeriodRule(
    index: number,
    patch: Partial<GlobalAvailabilityPeriodRule>
  ) {
    setAvailabilityDefaults((prev) => ({
      ...prev,
      periodRules: prev.periodRules.map((item, i) =>
        i === index ? { ...item, ...patch } : item
      ),
    }));
  }

  function removePeriodRule(index: number) {
    setAvailabilityDefaults((prev) => ({
      ...prev,
      periodRules: prev.periodRules.filter((_, i) => i !== index),
    }));
  }

  function addRecurringRule() {
    setAvailabilityDefaults((prev) => ({
      ...prev,
      recurringRules: [
        ...prev.recurringRules,
        {
          id: createId("rec"),
          label: "Recurring Availability Rule",
          status: "open",
          allWeekdays: true,
          weekdays: [1, 2, 3, 4, 5, 6, 7],
          allMonths: true,
          months: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
          startDate: null,
          endDate: null,
          isActive: true,
        },
      ],
    }));
  }

  function updateRecurringRule(
    index: number,
    patch: Partial<GlobalRecurringAvailabilityRule>
  ) {
    setAvailabilityDefaults((prev) => ({
      ...prev,
      recurringRules: prev.recurringRules.map((item, i) =>
        i === index ? { ...item, ...patch } : item
      ),
    }));
  }

  function removeRecurringRule(index: number) {
    setAvailabilityDefaults((prev) => ({
      ...prev,
      recurringRules: prev.recurringRules.filter((_, i) => i !== index),
    }));
  }

  function addClosureRule() {
    const today = new Date().toISOString().slice(0, 10);
    setAvailabilityDefaults((prev) => ({
      ...prev,
      closureRules: [
        ...prev.closureRules,
        {
          id: createId("close"),
          label: "Holiday Closure",
          startDate: today,
          endDate: today,
          reason: "",
          isActive: true,
        },
      ],
    }));
  }

  function updateClosureRule(
    index: number,
    patch: Partial<GlobalDateRangeClosureRule>
  ) {
    setAvailabilityDefaults((prev) => ({
      ...prev,
      closureRules: prev.closureRules.map((item, i) =>
        i === index ? { ...item, ...patch } : item
      ),
    }));
  }

  function removeClosureRule(index: number) {
    setAvailabilityDefaults((prev) => ({
      ...prev,
      closureRules: prev.closureRules.filter((_, i) => i !== index),
    }));
  }

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">
            General Pricing &amp; Availability Settings
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Configure global pricing, cancellation, and availability defaults.
            Services using global defaults inherit these changes automatically;
            custom service configurations remain independent.
          </p>
        </div>
        <div className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700">
          <MaterialIcon name="public" className="text-[16px] text-slate-500" />
          <span>Scope: Global Defaults</span>
        </div>
      </div>

      {/* Migration Pending Warning */}
      {migrationPending && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <div className="flex items-start gap-2.5">
            <MaterialIcon
              name="warning"
              className="mt-0.5 text-[18px] text-amber-600"
            />
            <div>
              <p className="font-semibold">Database Patch Required</p>
              <p className="mt-1 text-amber-800">
                The Pricing &amp; Availability engine tables were not found in
                the connected Supabase database. Apply{" "}
                <code className="rounded bg-amber-100 px-1 py-0.5 font-mono text-xs">
                  database-ngk-patch.sql
                </code>{" "}
                in the Supabase SQL Editor before saving changes.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Feedback Banner */}
      {feedback && (
        <div
          role="status"
          className={`flex items-start gap-2.5 rounded-xl border p-4 text-sm ${
            feedback.type === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : "border-rose-200 bg-rose-50 text-rose-900"
          }`}
        >
          <MaterialIcon
            name={feedback.type === "success" ? "check_circle" : "error"}
            className={`mt-0.5 text-[18px] ${
              feedback.type === "success" ? "text-emerald-600" : "text-rose-600"
            }`}
          />
          <p className="font-medium">{feedback.text}</p>
        </div>
      )}

      {/* Tabs */}
      <div className="border-b border-slate-200">
        <nav className="-mb-px flex flex-wrap gap-6" aria-label="Settings tabs">
          <button
            type="button"
            onClick={() => {
              setActiveTab("pricing");
              setFeedback(null);
            }}
            className={`inline-flex items-center gap-2 border-b-2 pb-3 text-sm font-medium transition-colors ${
              activeTab === "pricing"
                ? "border-slate-900 text-slate-900"
                : "border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-700"
            }`}
          >
            <MaterialIcon name="payments" className="text-[18px]" />
            <span>General Pricing Settings</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab("availability");
              setFeedback(null);
            }}
            className={`inline-flex items-center gap-2 border-b-2 pb-3 text-sm font-medium transition-colors ${
              activeTab === "availability"
                ? "border-slate-900 text-slate-900"
                : "border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-700"
            }`}
          >
            <MaterialIcon name="event_available" className="text-[18px]" />
            <span>General Availability Settings</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab("audit");
              setFeedback(null);
            }}
            className={`inline-flex items-center gap-2 border-b-2 pb-3 text-sm font-medium transition-colors ${
              activeTab === "audit"
                ? "border-slate-900 text-slate-900"
                : "border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-700"
            }`}
          >
            <MaterialIcon name="history" className="text-[18px]" />
            <span>Audit History ({auditLogs.length})</span>
          </button>
        </nav>
      </div>

      {/* =================================================================== */}
      {/* TAB 1: GENERAL PRICING SETTINGS                                     */}
      {/* =================================================================== */}
      {activeTab === "pricing" && (
        <div className="space-y-6">
          {/* Core Currency & Pricing Defaults */}
          <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
            <div className="mb-4">
              <h2 className="text-base font-semibold text-slate-900">
                Base Currency &amp; Global Pricing Defaults
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                Base currency defaults to USD. Individual service overrides are
                configured per tour in the Tour Pricing phase.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              <div>
                <label
                  htmlFor="base-currency"
                  className="block text-xs font-medium text-slate-700"
                >
                  Base Currency
                </label>
                <select
                  id="base-currency"
                  value={baseCurrency}
                  onChange={(e) => setBaseCurrency(e.target.value)}
                  className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
                >
                  {currencies.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.code} — {c.name} ({c.symbol})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="default-tour-levels"
                  className="block text-xs font-medium text-slate-700"
                >
                  Default Tour Pricing Levels (Adult / Child 1–N)
                </label>
                <input
                  id="default-tour-levels"
                  type="number"
                  min={1}
                  max={500}
                  value={defaultTourPricingLevels}
                  onChange={(e) =>
                    setDefaultTourPricingLevels(Number(e.target.value) || 45)
                  }
                  className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="default-tax-rate"
                  className="block text-xs font-medium text-slate-700"
                >
                  Default Tax / VAT Rate (%)
                </label>
                <input
                  id="default-tax-rate"
                  type="number"
                  min={0}
                  max={100}
                  step="0.01"
                  value={defaultTaxRatePercent}
                  onChange={(e) => setDefaultTaxRatePercent(e.target.value)}
                  className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="default-hold-minutes"
                  className="block text-xs font-medium text-slate-700"
                >
                  Default Hold Duration (minutes)
                </label>
                <input
                  id="default-hold-minutes"
                  type="number"
                  min={1}
                  max={10080}
                  value={defaultHoldMinutes}
                  onChange={(e) =>
                    setDefaultHoldMinutes(Number(e.target.value) || 15)
                  }
                  className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="default-confirmation-mode"
                  className="block text-xs font-medium text-slate-700"
                >
                  Default Confirmation Mode
                </label>
                <select
                  id="default-confirmation-mode"
                  value={defaultConfirmationMode}
                  onChange={(e) =>
                    setDefaultConfirmationMode(
                      e.target.value as EngineConfirmationMode
                    )
                  }
                  className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
                >
                  <option value="instant">Instant Confirmation</option>
                  <option value="on_request">Manual / On-Request</option>
                </select>
              </div>

              <div className="flex flex-col justify-end gap-2 pb-1">
                <label className="inline-flex items-center gap-2 text-sm text-slate-700">
                  <input
                    type="checkbox"
                    checked={taxInclusive}
                    onChange={(e) => setTaxInclusive(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-slate-900"
                  />
                  <span>Prices include tax by default</span>
                </label>
              </div>
            </div>
          </section>

          {/* Default Refundable Policy & Global Cancellation Policy Windows */}
          <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Default Refundable Policy &amp; Global Cancellation Windows
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                  Configure the default refundable/non-refundable stance and
                  multiple time-based cancellation windows (fixed amount or
                  percentage).
                </p>
              </div>
              <button
                type="button"
                onClick={addCancellationWindow}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <MaterialIcon name="add" className="text-[16px]" />
                <span>Add Window</span>
              </button>
            </div>

            <div className="mt-4 flex flex-wrap gap-4 rounded-lg border border-slate-200 bg-slate-50 p-3.5">
              <label className="inline-flex items-center gap-2 text-sm font-medium text-slate-800">
                <input
                  type="radio"
                  name="default-refundable"
                  checked={defaultIsRefundable}
                  onChange={() => setDefaultIsRefundable(true)}
                  className="h-4 w-4 border-slate-300 text-slate-900"
                />
                <span>Refundable by default (uses windows below)</span>
              </label>
              <label className="inline-flex items-center gap-2 text-sm font-medium text-slate-800">
                <input
                  type="radio"
                  name="default-refundable"
                  checked={!defaultIsRefundable}
                  onChange={() => setDefaultIsRefundable(false)}
                  className="h-4 w-4 border-slate-300 text-slate-900"
                />
                <span>Non-refundable by default</span>
              </label>
            </div>

            {cancellationWindows.length === 0 ? (
              <p className="mt-4 rounded-lg border border-dashed border-slate-200 p-4 text-center text-xs text-slate-500">
                No global cancellation windows configured yet. Click &ldquo;Add
                Window&rdquo; to define cancellation deadlines and charges.
              </p>
            ) : (
              <div className="mt-4 space-y-3">
                {cancellationWindows.map((win, idx) => (
                  <div
                    key={`win-${idx}`}
                    className="grid grid-cols-1 gap-3 rounded-lg border border-slate-200 bg-slate-50/50 p-3.5 md:grid-cols-12"
                  >
                    <div className="md:col-span-2">
                      <label className="block text-xs font-medium text-slate-600">
                        Hours Before Start
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={8760}
                        value={win.hoursBeforeStart}
                        onChange={(e) =>
                          updateCancellationWindow(idx, {
                            hoursBeforeStart: Number(e.target.value) || 0,
                          })
                        }
                        className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                      />
                    </div>

                    <div className="md:col-span-2">
                      <label className="block text-xs font-medium text-slate-600">
                        Charge Type
                      </label>
                      <select
                        value={win.chargeType}
                        onChange={(e) => {
                          const nextType = e.target.value as CancellationChargeType;
                          updateCancellationWindow(idx, {
                            chargeType: nextType,
                            chargePercentageBps:
                              nextType === "percentage" ? 5000 : null,
                            chargeFixedMinor:
                              nextType === "fixed_amount" ? 0 : null,
                            currencyCode:
                              nextType === "fixed_amount" ? baseCurrency : null,
                          });
                        }}
                        className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                      >
                        <option value="percentage">Percentage (%)</option>
                        <option value="fixed_amount">
                          Fixed ({baseCurrency})
                        </option>
                      </select>
                    </div>

                    <div className="md:col-span-2">
                      <label className="block text-xs font-medium text-slate-600">
                        {win.chargeType === "percentage"
                          ? "Penalty (%)"
                          : `Penalty (${win.currencyCode || baseCurrency})`}
                      </label>
                      {win.chargeType === "percentage" ? (
                        <input
                          type="number"
                          min={0}
                          max={100}
                          step="0.01"
                          value={bpsToPercent(win.chargePercentageBps)}
                          onChange={(e) =>
                            updateCancellationWindow(idx, {
                              chargePercentageBps: percentToBps(e.target.value),
                            })
                          }
                          className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                        />
                      ) : (
                        <input
                          type="number"
                          min={0}
                          step="0.01"
                          value={minorToMajor(win.chargeFixedMinor)}
                          onChange={(e) =>
                            updateCancellationWindow(idx, {
                              chargeFixedMinor: majorToMinor(e.target.value),
                              currencyCode: win.currencyCode || baseCurrency,
                            })
                          }
                          className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                        />
                      )}
                    </div>

                    <div className="md:col-span-4">
                      <label className="block text-xs font-medium text-slate-600">
                        Description
                      </label>
                      <input
                        type="text"
                        placeholder="e.g. 50% fee within 24h of start"
                        value={win.description ?? ""}
                        onChange={(e) =>
                          updateCancellationWindow(idx, {
                            description: e.target.value,
                          })
                        }
                        className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                      />
                    </div>

                    <div className="flex items-end justify-between gap-2 md:col-span-2">
                      <label className="inline-flex items-center gap-1.5 text-xs text-slate-700">
                        <input
                          type="checkbox"
                          checked={win.isActive !== false}
                          onChange={(e) =>
                            updateCancellationWindow(idx, {
                              isActive: e.target.checked,
                            })
                          }
                          className="h-4 w-4 rounded border-slate-300"
                        />
                        <span>Active</span>
                      </label>
                      <button
                        type="button"
                        onClick={() => removeCancellationWindow(idx)}
                        aria-label={`Remove cancellation window ${idx + 1}`}
                        className="rounded-lg p-1.5 text-slate-500 hover:bg-rose-50 hover:text-rose-600"
                      >
                        <MaterialIcon name="delete" className="text-[18px]" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Global Peak-Day & Seasonal Price Adjustments */}
          <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Global Peak-Day &amp; Seasonal Price Adjustments
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                  Define global percentage or fixed-amount adjustments for peak
                  days, weekends, holidays, or seasonal periods.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => addPriceAdjustment("peak_day")}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <MaterialIcon name="add" className="text-[16px]" />
                  <span>Add Peak-Day Rule</span>
                </button>
                <button
                  type="button"
                  onClick={() => addPriceAdjustment("seasonal")}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <MaterialIcon name="add" className="text-[16px]" />
                  <span>Add Seasonal Rule</span>
                </button>
              </div>
            </div>

            {priceAdjustments.length === 0 ? (
              <p className="mt-4 rounded-lg border border-dashed border-slate-200 p-4 text-center text-xs text-slate-500">
                No global peak-day or seasonal adjustments configured.
              </p>
            ) : (
              <div className="mt-4 space-y-4">
                {priceAdjustments.map((rule, idx) => (
                  <div
                    key={rule.id}
                    className="space-y-3 rounded-lg border border-slate-200 bg-slate-50/50 p-4"
                  >
                    <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
                      <div className="md:col-span-3">
                        <label className="block text-xs font-medium text-slate-600">
                          Rule Name
                        </label>
                        <input
                          type="text"
                          value={rule.name}
                          onChange={(e) =>
                            updatePriceAdjustment(idx, { name: e.target.value })
                          }
                          className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                        />
                      </div>

                      <div className="md:col-span-2">
                        <label className="block text-xs font-medium text-slate-600">
                          Category
                        </label>
                        <select
                          value={rule.kind}
                          onChange={(e) =>
                            updatePriceAdjustment(idx, {
                              kind: e.target.value as "peak_day" | "seasonal",
                            })
                          }
                          className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                        >
                          <option value="peak_day">Peak Day</option>
                          <option value="seasonal">Seasonal</option>
                        </select>
                      </div>

                      <div className="md:col-span-2">
                        <label className="block text-xs font-medium text-slate-600">
                          Direction
                        </label>
                        <select
                          value={rule.direction}
                          onChange={(e) =>
                            updatePriceAdjustment(idx, {
                              direction: e.target.value as
                                | "increase"
                                | "decrease",
                            })
                          }
                          className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                        >
                          <option value="increase">Increase (+)</option>
                          <option value="decrease">Decrease (-)</option>
                        </select>
                      </div>

                      <div className="md:col-span-2">
                        <label className="block text-xs font-medium text-slate-600">
                          Value Type
                        </label>
                        <select
                          value={rule.valueType}
                          onChange={(e) => {
                            const next = e.target.value as
                              | "percentage"
                              | "fixed_amount";
                            updatePriceAdjustment(idx, {
                              valueType: next,
                              percentageBps: next === "percentage" ? 1000 : null,
                              fixedAmountMinor:
                                next === "fixed_amount" ? 0 : null,
                            });
                          }}
                          className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                        >
                          <option value="percentage">Percentage (%)</option>
                          <option value="fixed_amount">
                            Fixed ({baseCurrency})
                          </option>
                        </select>
                      </div>

                      <div className="md:col-span-2">
                        <label className="block text-xs font-medium text-slate-600">
                          {rule.valueType === "percentage"
                            ? "Amount (%)"
                            : `Amount (${baseCurrency})`}
                        </label>
                        {rule.valueType === "percentage" ? (
                          <input
                            type="number"
                            min={0}
                            max={1000}
                            step="0.01"
                            value={bpsToPercent(rule.percentageBps)}
                            onChange={(e) =>
                              updatePriceAdjustment(idx, {
                                percentageBps: percentToBps(e.target.value),
                              })
                            }
                            className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                          />
                        ) : (
                          <input
                            type="number"
                            min={0}
                            step="0.01"
                            value={minorToMajor(rule.fixedAmountMinor)}
                            onChange={(e) =>
                              updatePriceAdjustment(idx, {
                                fixedAmountMinor: majorToMinor(e.target.value),
                              })
                            }
                            className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                          />
                        )}
                      </div>

                      <div className="flex items-end justify-end md:col-span-1">
                        <button
                          type="button"
                          onClick={() => removePriceAdjustment(idx)}
                          aria-label={`Remove adjustment ${rule.name}`}
                          className="rounded-lg p-1.5 text-slate-500 hover:bg-rose-50 hover:text-rose-600"
                        >
                          <MaterialIcon name="delete" className="text-[18px]" />
                        </button>
                      </div>
                    </div>

                    {/* Date range + weekdays + months + active */}
                    <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
                      <div className="md:col-span-3">
                        <label className="block text-xs font-medium text-slate-600">
                          Start Date (optional)
                        </label>
                        <input
                          type="date"
                          value={rule.startDate ?? ""}
                          onChange={(e) =>
                            updatePriceAdjustment(idx, {
                              startDate: e.target.value || null,
                            })
                          }
                          className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                        />
                      </div>
                      <div className="md:col-span-3">
                        <label className="block text-xs font-medium text-slate-600">
                          End Date (optional)
                        </label>
                        <input
                          type="date"
                          value={rule.endDate ?? ""}
                          onChange={(e) =>
                            updatePriceAdjustment(idx, {
                              endDate: e.target.value || null,
                            })
                          }
                          className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                        />
                      </div>
                      <div className="md:col-span-4">
                        <span className="block text-xs font-medium text-slate-600">
                          Weekdays (leave empty for all)
                        </span>
                        <div className="mt-1 flex flex-wrap gap-1">
                          {WEEKDAY_OPTIONS.map((day) => {
                            const selected = rule.weekdays.includes(day.value);
                            return (
                              <button
                                key={day.value}
                                type="button"
                                onClick={() =>
                                  updatePriceAdjustment(idx, {
                                    weekdays: toggleIntInList(
                                      rule.weekdays,
                                      day.value
                                    ),
                                  })
                                }
                                className={`rounded-md border px-2 py-1 text-xs font-medium ${
                                  selected
                                    ? "border-slate-900 bg-slate-900 text-white"
                                    : "border-slate-300 bg-white text-slate-700 hover:bg-slate-100"
                                }`}
                              >
                                {day.short}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                      <div className="flex items-end md:col-span-2">
                        <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700">
                          <input
                            type="checkbox"
                            checked={rule.isActive}
                            onChange={(e) =>
                              updatePriceAdjustment(idx, {
                                isActive: e.target.checked,
                              })
                            }
                            className="h-4 w-4 rounded border-slate-300"
                          />
                          <span>Active</span>
                        </label>
                      </div>
                    </div>

                    <div>
                      <span className="block text-xs font-medium text-slate-600">
                        Months (leave empty for all)
                      </span>
                      <div className="mt-1 flex flex-wrap gap-1">
                        {MONTH_OPTIONS.map((month) => {
                          const selected = rule.months.includes(month.value);
                          return (
                            <button
                              key={month.value}
                              type="button"
                              onClick={() =>
                                updatePriceAdjustment(idx, {
                                  months: toggleIntInList(
                                    rule.months,
                                    month.value
                                  ),
                                })
                              }
                              className={`rounded-md border px-2 py-1 text-xs font-medium ${
                                selected
                                  ? "border-slate-900 bg-slate-900 text-white"
                                  : "border-slate-300 bg-white text-slate-700 hover:bg-slate-100"
                              }`}
                            >
                              {month.short}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Global Default Discount Settings */}
          <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
            <div className="mb-4">
              <h2 className="text-base font-semibold text-slate-900">
                Global Default Discount Settings
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                Set global guardrails and default discount parameters inherited
                by services using global defaults.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
              <div className="flex flex-col justify-center gap-2">
                <label className="inline-flex items-center gap-2 text-sm text-slate-700">
                  <input
                    type="checkbox"
                    checked={discounts.allowGlobalDiscounts}
                    onChange={(e) =>
                      setDiscounts((prev) => ({
                        ...prev,
                        allowGlobalDiscounts: e.target.checked,
                      }))
                    }
                    className="h-4 w-4 rounded border-slate-300"
                  />
                  <span>Enable global discounts</span>
                </label>
                <label className="inline-flex items-center gap-2 text-sm text-slate-700">
                  <input
                    type="checkbox"
                    checked={discounts.allowStackingWithAdjustments}
                    onChange={(e) =>
                      setDiscounts((prev) => ({
                        ...prev,
                        allowStackingWithAdjustments: e.target.checked,
                      }))
                    }
                    className="h-4 w-4 rounded border-slate-300"
                  />
                  <span>Allow stacking with peak/seasonal rules</span>
                </label>
              </div>

              <div>
                <label
                  htmlFor="max-discount-pct"
                  className="block text-xs font-medium text-slate-700"
                >
                  Max Discount Cap (%)
                </label>
                <input
                  id="max-discount-pct"
                  type="number"
                  min={0}
                  max={100}
                  step="0.01"
                  value={bpsToPercent(discounts.maxDiscountPercentageBps)}
                  onChange={(e) =>
                    setDiscounts((prev) => ({
                      ...prev,
                      maxDiscountPercentageBps: percentToBps(e.target.value),
                    }))
                  }
                  className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label
                  htmlFor="default-discount-type"
                  className="block text-xs font-medium text-slate-700"
                >
                  Default Discount Type
                </label>
                <select
                  id="default-discount-type"
                  value={discounts.defaultDiscountType}
                  onChange={(e) => {
                    const nextType = e.target.value as
                      | "percentage"
                      | "fixed_amount";
                    setDiscounts((prev) => ({
                      ...prev,
                      defaultDiscountType: nextType,
                      defaultDiscountPercentageBps:
                        nextType === "percentage" ? 0 : null,
                      defaultDiscountFixedMinor:
                        nextType === "fixed_amount" ? 0 : null,
                    }));
                  }}
                  className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  <option value="percentage">Percentage (%)</option>
                  <option value="fixed_amount">Fixed ({baseCurrency})</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="default-discount-value"
                  className="block text-xs font-medium text-slate-700"
                >
                  {discounts.defaultDiscountType === "percentage"
                    ? "Default Discount (%)"
                    : `Default Discount (${baseCurrency})`}
                </label>
                {discounts.defaultDiscountType === "percentage" ? (
                  <input
                    id="default-discount-value"
                    type="number"
                    min={0}
                    max={100}
                    step="0.01"
                    value={bpsToPercent(discounts.defaultDiscountPercentageBps)}
                    onChange={(e) =>
                      setDiscounts((prev) => ({
                        ...prev,
                        defaultDiscountPercentageBps: percentToBps(
                          e.target.value
                        ),
                      }))
                    }
                    className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                ) : (
                  <input
                    id="default-discount-value"
                    type="number"
                    min={0}
                    step="0.01"
                    value={minorToMajor(discounts.defaultDiscountFixedMinor)}
                    onChange={(e) =>
                      setDiscounts((prev) => ({
                        ...prev,
                        defaultDiscountFixedMinor: majorToMinor(e.target.value),
                      }))
                    }
                    className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                )}
              </div>
            </div>
          </section>

          {/* Save Pricing Button */}
          <div className="flex justify-end">
            <button
              type="button"
              disabled={isPending || migrationPending}
              onClick={handleSavePricing}
              className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-medium text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <MaterialIcon name="save" className="text-[18px]" />
              <span>
                {isPending ? "Saving..." : "Save General Pricing Settings"}
              </span>
            </button>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 2: GENERAL AVAILABILITY SETTINGS                                */}
      {/* =================================================================== */}
      {activeTab === "availability" && (
        <div className="space-y-6">
          {/* Core Cutoff, Timezone & Base Schedule */}
          <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
            <div className="mb-4">
              <h2 className="text-base font-semibold text-slate-900">
                Advance Booking Cutoff, Timezone &amp; Default Schedule
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                Global availability governs open/closed dates, weekdays, months,
                closures, and advance booking notice. Daily passenger capacity
                limits are not imposed.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              <div>
                <label
                  htmlFor="default-cutoff-hours"
                  className="block text-xs font-medium text-slate-700"
                >
                  Advance Booking Minimum Hours
                </label>
                <input
                  id="default-cutoff-hours"
                  type="number"
                  min={0}
                  max={8760}
                  value={defaultCutoffHours}
                  onChange={(e) =>
                    setDefaultCutoffHours(Number(e.target.value) || 0)
                  }
                  className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label
                  htmlFor="default-timezone-select"
                  className="block text-xs font-medium text-slate-700"
                >
                  Default Timezone (IANA)
                </label>
                <input
                  id="default-timezone-select"
                  list="iana-timezone-list"
                  type="text"
                  value={defaultTimezone}
                  onChange={(e) => setDefaultTimezone(e.target.value)}
                  placeholder="e.g. UTC, Asia/Dubai"
                  className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <datalist id="iana-timezone-list">
                  {COMMON_TIMEZONES.map((tz) => (
                    <option key={tz} value={tz} />
                  ))}
                </datalist>
              </div>

              <div>
                <label
                  htmlFor="default-open-status"
                  className="block text-xs font-medium text-slate-700"
                >
                  Baseline Calendar Status
                </label>
                <select
                  id="default-open-status"
                  value={availabilityDefaults.defaultOpenStatus}
                  onChange={(e) =>
                    setAvailabilityDefaults((prev) => ({
                      ...prev,
                      defaultOpenStatus: e.target.value as
                        | "open"
                        | "closed",
                    }))
                  }
                  className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  <option value="open">Open by default</option>
                  <option value="closed">Closed by default (open via rules)</option>
                </select>
              </div>
            </div>

            {/* Weekdays */}
            <div className="mt-5 border-t border-slate-100 pt-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                  Operating Weekdays
                </span>
                <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700">
                  <input
                    type="checkbox"
                    checked={availabilityDefaults.allWeekdays}
                    onChange={(e) =>
                      setAvailabilityDefaults((prev) => ({
                        ...prev,
                        allWeekdays: e.target.checked,
                        allowedWeekdays: e.target.checked
                          ? [1, 2, 3, 4, 5, 6, 7]
                          : prev.allowedWeekdays.length > 0
                            ? prev.allowedWeekdays
                            : [1, 2, 3, 4, 5],
                      }))
                    }
                    className="h-4 w-4 rounded border-slate-300"
                  />
                  <span>All Weekdays</span>
                </label>
              </div>
              <div className="mt-2 flex flex-wrap gap-2">
                {WEEKDAY_OPTIONS.map((day) => {
                  const selected =
                    availabilityDefaults.allWeekdays ||
                    availabilityDefaults.allowedWeekdays.includes(day.value);
                  return (
                    <button
                      key={day.value}
                      type="button"
                      disabled={availabilityDefaults.allWeekdays}
                      onClick={() =>
                        setAvailabilityDefaults((prev) => ({
                          ...prev,
                          allowedWeekdays: toggleIntInList(
                            prev.allowedWeekdays,
                            day.value
                          ),
                        }))
                      }
                      className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                        selected
                          ? "border-slate-900 bg-slate-900 text-white"
                          : "border-slate-300 bg-white text-slate-700 hover:bg-slate-100"
                      } disabled:opacity-60`}
                    >
                      {day.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Months */}
            <div className="mt-5 border-t border-slate-100 pt-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                  Operating Months
                </span>
                <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700">
                  <input
                    type="checkbox"
                    checked={availabilityDefaults.allMonths}
                    onChange={(e) =>
                      setAvailabilityDefaults((prev) => ({
                        ...prev,
                        allMonths: e.target.checked,
                        allowedMonths: e.target.checked
                          ? [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]
                          : prev.allowedMonths.length > 0
                            ? prev.allowedMonths
                            : [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
                      }))
                    }
                    className="h-4 w-4 rounded border-slate-300"
                  />
                  <span>All Months</span>
                </label>
              </div>
              <div className="mt-2 flex flex-wrap gap-2">
                {MONTH_OPTIONS.map((month) => {
                  const selected =
                    availabilityDefaults.allMonths ||
                    availabilityDefaults.allowedMonths.includes(month.value);
                  return (
                    <button
                      key={month.value}
                      type="button"
                      disabled={availabilityDefaults.allMonths}
                      onClick={() =>
                        setAvailabilityDefaults((prev) => ({
                          ...prev,
                          allowedMonths: toggleIntInList(
                            prev.allowedMonths,
                            month.value
                          ),
                        }))
                      }
                      className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                        selected
                          ? "border-slate-900 bg-slate-900 text-white"
                          : "border-slate-300 bg-white text-slate-700 hover:bg-slate-100"
                      } disabled:opacity-60`}
                    >
                      {month.short}
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          {/* Open & Closed Date-Range Periods */}
          <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Open &amp; Closed Date-Range Periods
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                  Define explicit date ranges that open or close availability
                  globally.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => addPeriodRule("open")}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <MaterialIcon name="add" className="text-[16px]" />
                  <span>Add Open Period</span>
                </button>
                <button
                  type="button"
                  onClick={() => addPeriodRule("closed")}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <MaterialIcon name="add" className="text-[16px]" />
                  <span>Add Closed Period</span>
                </button>
              </div>
            </div>

            {availabilityDefaults.periodRules.length === 0 ? (
              <p className="mt-4 rounded-lg border border-dashed border-slate-200 p-4 text-center text-xs text-slate-500">
                No date-range periods configured.
              </p>
            ) : (
              <div className="mt-4 space-y-3">
                {availabilityDefaults.periodRules.map((rule, idx) => (
                  <div
                    key={rule.id}
                    className="grid grid-cols-1 gap-3 rounded-lg border border-slate-200 bg-slate-50/50 p-3.5 md:grid-cols-12"
                  >
                    <div className="md:col-span-4">
                      <label className="block text-xs font-medium text-slate-600">
                        Label
                      </label>
                      <input
                        type="text"
                        value={rule.label}
                        onChange={(e) =>
                          updatePeriodRule(idx, { label: e.target.value })
                        }
                        className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                      />
                    </div>
                    <div className="md:col-span-2">
                      <label className="block text-xs font-medium text-slate-600">
                        Status
                      </label>
                      <select
                        value={rule.status}
                        onChange={(e) =>
                          updatePeriodRule(idx, {
                            status: e.target.value as "open" | "closed",
                          })
                        }
                        className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                      >
                        <option value="open">Open</option>
                        <option value="closed">Closed</option>
                      </select>
                    </div>
                    <div className="md:col-span-2">
                      <label className="block text-xs font-medium text-slate-600">
                        Start Date
                      </label>
                      <input
                        type="date"
                        value={rule.startDate}
                        onChange={(e) =>
                          updatePeriodRule(idx, { startDate: e.target.value })
                        }
                        className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                      />
                    </div>
                    <div className="md:col-span-2">
                      <label className="block text-xs font-medium text-slate-600">
                        End Date
                      </label>
                      <input
                        type="date"
                        value={rule.endDate}
                        onChange={(e) =>
                          updatePeriodRule(idx, { endDate: e.target.value })
                        }
                        className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                      />
                    </div>
                    <div className="flex items-end justify-between gap-2 md:col-span-2">
                      <label className="inline-flex items-center gap-1.5 text-xs text-slate-700">
                        <input
                          type="checkbox"
                          checked={rule.isActive}
                          onChange={(e) =>
                            updatePeriodRule(idx, {
                              isActive: e.target.checked,
                            })
                          }
                          className="h-4 w-4 rounded border-slate-300"
                        />
                        <span>Active</span>
                      </label>
                      <button
                        type="button"
                        onClick={() => removePeriodRule(idx)}
                        aria-label={`Remove period ${rule.label}`}
                        className="rounded-lg p-1.5 text-slate-500 hover:bg-rose-50 hover:text-rose-600"
                      >
                        <MaterialIcon name="delete" className="text-[18px]" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Recurring Availability Rules */}
          <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Recurring Availability Rules
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                  Combine selected weekdays, months, and optional date bounds
                  for recurring open or closed schedules.
                </p>
              </div>
              <button
                type="button"
                onClick={addRecurringRule}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <MaterialIcon name="add" className="text-[16px]" />
                <span>Add Recurring Rule</span>
              </button>
            </div>

            {availabilityDefaults.recurringRules.length === 0 ? (
              <p className="mt-4 rounded-lg border border-dashed border-slate-200 p-4 text-center text-xs text-slate-500">
                No recurring availability rules configured.
              </p>
            ) : (
              <div className="mt-4 space-y-4">
                {availabilityDefaults.recurringRules.map((rule, idx) => (
                  <div
                    key={rule.id}
                    className="space-y-3 rounded-lg border border-slate-200 bg-slate-50/50 p-4"
                  >
                    <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
                      <div className="md:col-span-4">
                        <label className="block text-xs font-medium text-slate-600">
                          Rule Label
                        </label>
                        <input
                          type="text"
                          value={rule.label}
                          onChange={(e) =>
                            updateRecurringRule(idx, { label: e.target.value })
                          }
                          className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                        />
                      </div>
                      <div className="md:col-span-2">
                        <label className="block text-xs font-medium text-slate-600">
                          Status
                        </label>
                        <select
                          value={rule.status}
                          onChange={(e) =>
                            updateRecurringRule(idx, {
                              status: e.target.value as "open" | "closed",
                            })
                          }
                          className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                        >
                          <option value="open">Open</option>
                          <option value="closed">Closed</option>
                        </select>
                      </div>
                      <div className="md:col-span-2">
                        <label className="block text-xs font-medium text-slate-600">
                          Start Date (opt.)
                        </label>
                        <input
                          type="date"
                          value={rule.startDate ?? ""}
                          onChange={(e) =>
                            updateRecurringRule(idx, {
                              startDate: e.target.value || null,
                            })
                          }
                          className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                        />
                      </div>
                      <div className="md:col-span-2">
                        <label className="block text-xs font-medium text-slate-600">
                          End Date (opt.)
                        </label>
                        <input
                          type="date"
                          value={rule.endDate ?? ""}
                          onChange={(e) =>
                            updateRecurringRule(idx, {
                              endDate: e.target.value || null,
                            })
                          }
                          className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                        />
                      </div>
                      <div className="flex items-end justify-between gap-2 md:col-span-2">
                        <label className="inline-flex items-center gap-1.5 text-xs text-slate-700">
                          <input
                            type="checkbox"
                            checked={rule.isActive}
                            onChange={(e) =>
                              updateRecurringRule(idx, {
                                isActive: e.target.checked,
                              })
                            }
                            className="h-4 w-4 rounded border-slate-300"
                          />
                          <span>Active</span>
                        </label>
                        <button
                          type="button"
                          onClick={() => removeRecurringRule(idx)}
                          aria-label={`Remove recurring rule ${rule.label}`}
                          className="rounded-lg p-1.5 text-slate-500 hover:bg-rose-50 hover:text-rose-600"
                        >
                          <MaterialIcon name="delete" className="text-[18px]" />
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                      <div>
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-medium text-slate-600">
                            Weekdays
                          </span>
                          <label className="inline-flex items-center gap-1.5 text-xs text-slate-600">
                            <input
                              type="checkbox"
                              checked={rule.allWeekdays}
                              onChange={(e) =>
                                updateRecurringRule(idx, {
                                  allWeekdays: e.target.checked,
                                  weekdays: e.target.checked
                                    ? [1, 2, 3, 4, 5, 6, 7]
                                    : rule.weekdays,
                                })
                              }
                              className="h-3.5 w-3.5 rounded border-slate-300"
                            />
                            <span>All</span>
                          </label>
                        </div>
                        <div className="mt-1 flex flex-wrap gap-1">
                          {WEEKDAY_OPTIONS.map((day) => {
                            const selected =
                              rule.allWeekdays ||
                              rule.weekdays.includes(day.value);
                            return (
                              <button
                                key={day.value}
                                type="button"
                                disabled={rule.allWeekdays}
                                onClick={() =>
                                  updateRecurringRule(idx, {
                                    weekdays: toggleIntInList(
                                      rule.weekdays,
                                      day.value
                                    ),
                                  })
                                }
                                className={`rounded-md border px-2 py-1 text-xs font-medium ${
                                  selected
                                    ? "border-slate-900 bg-slate-900 text-white"
                                    : "border-slate-300 bg-white text-slate-700"
                                } disabled:opacity-60`}
                              >
                                {day.short}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div>
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-medium text-slate-600">
                            Months
                          </span>
                          <label className="inline-flex items-center gap-1.5 text-xs text-slate-600">
                            <input
                              type="checkbox"
                              checked={rule.allMonths}
                              onChange={(e) =>
                                updateRecurringRule(idx, {
                                  allMonths: e.target.checked,
                                  months: e.target.checked
                                    ? [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]
                                    : rule.months,
                                })
                              }
                              className="h-3.5 w-3.5 rounded border-slate-300"
                            />
                            <span>All</span>
                          </label>
                        </div>
                        <div className="mt-1 flex flex-wrap gap-1">
                          {MONTH_OPTIONS.map((month) => {
                            const selected =
                              rule.allMonths ||
                              rule.months.includes(month.value);
                            return (
                              <button
                                key={month.value}
                                type="button"
                                disabled={rule.allMonths}
                                onClick={() =>
                                  updateRecurringRule(idx, {
                                    months: toggleIntInList(
                                      rule.months,
                                      month.value
                                    ),
                                  })
                                }
                                className={`rounded-md border px-2 py-1 text-xs font-medium ${
                                  selected
                                    ? "border-slate-900 bg-slate-900 text-white"
                                    : "border-slate-300 bg-white text-slate-700"
                                } disabled:opacity-60`}
                              >
                                {month.short}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Date-Range Closure Rules */}
          <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Date-Range Closure Rules
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                  Blackout or holiday closures that override open periods for
                  all services inheriting global defaults.
                </p>
              </div>
              <button
                type="button"
                onClick={addClosureRule}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <MaterialIcon name="add" className="text-[16px]" />
                <span>Add Closure Rule</span>
              </button>
            </div>

            {availabilityDefaults.closureRules.length === 0 ? (
              <p className="mt-4 rounded-lg border border-dashed border-slate-200 p-4 text-center text-xs text-slate-500">
                No date-range closure rules configured.
              </p>
            ) : (
              <div className="mt-4 space-y-3">
                {availabilityDefaults.closureRules.map((rule, idx) => (
                  <div
                    key={rule.id}
                    className="grid grid-cols-1 gap-3 rounded-lg border border-slate-200 bg-slate-50/50 p-3.5 md:grid-cols-12"
                  >
                    <div className="md:col-span-3">
                      <label className="block text-xs font-medium text-slate-600">
                        Closure Label
                      </label>
                      <input
                        type="text"
                        value={rule.label}
                        onChange={(e) =>
                          updateClosureRule(idx, { label: e.target.value })
                        }
                        className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                      />
                    </div>
                    <div className="md:col-span-2">
                      <label className="block text-xs font-medium text-slate-600">
                        Start Date
                      </label>
                      <input
                        type="date"
                        value={rule.startDate}
                        onChange={(e) =>
                          updateClosureRule(idx, { startDate: e.target.value })
                        }
                        className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                      />
                    </div>
                    <div className="md:col-span-2">
                      <label className="block text-xs font-medium text-slate-600">
                        End Date
                      </label>
                      <input
                        type="date"
                        value={rule.endDate}
                        onChange={(e) =>
                          updateClosureRule(idx, { endDate: e.target.value })
                        }
                        className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                      />
                    </div>
                    <div className="md:col-span-3">
                      <label className="block text-xs font-medium text-slate-600">
                        Reason (optional)
                      </label>
                      <input
                        type="text"
                        placeholder="e.g. Public holiday / maintenance"
                        value={rule.reason}
                        onChange={(e) =>
                          updateClosureRule(idx, { reason: e.target.value })
                        }
                        className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                      />
                    </div>
                    <div className="flex items-end justify-between gap-2 md:col-span-2">
                      <label className="inline-flex items-center gap-1.5 text-xs text-slate-700">
                        <input
                          type="checkbox"
                          checked={rule.isActive}
                          onChange={(e) =>
                            updateClosureRule(idx, {
                              isActive: e.target.checked,
                            })
                          }
                          className="h-4 w-4 rounded border-slate-300"
                        />
                        <span>Active</span>
                      </label>
                      <button
                        type="button"
                        onClick={() => removeClosureRule(idx)}
                        aria-label={`Remove closure ${rule.label}`}
                        className="rounded-lg p-1.5 text-slate-500 hover:bg-rose-50 hover:text-rose-600"
                      >
                        <MaterialIcon name="delete" className="text-[18px]" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Save Availability Button */}
          <div className="flex justify-end">
            <button
              type="button"
              disabled={isPending || migrationPending}
              onClick={handleSaveAvailability}
              className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-medium text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <MaterialIcon name="save" className="text-[18px]" />
              <span>
                {isPending ? "Saving..." : "Save General Availability Settings"}
              </span>
            </button>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 3: AUDIT HISTORY                                                */}
      {/* =================================================================== */}
      {activeTab === "audit" && (
        <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
          <div className="mb-4">
            <h2 className="text-base font-semibold text-slate-900">
              Recent Settings Audit Log
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Every save records the actor, timestamp, and before/after values
              in the append-only audit log.
            </p>
          </div>

          {auditLogs.length === 0 ? (
            <p className="rounded-lg border border-dashed border-slate-200 p-6 text-center text-xs text-slate-500">
              No settings changes recorded yet.
            </p>
          ) : (
            <div className="divide-y divide-slate-200">
              {auditLogs.map((entry) => {
                const isExpanded = expandedAuditId === entry.id;
                return (
                  <div key={entry.id} className="py-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="inline-flex items-center rounded-md bg-slate-100 px-2 py-0.5 font-mono text-xs font-medium text-slate-800">
                          {entry.action}
                        </span>
                        <span className="ml-2 text-xs text-slate-600">
                          by{" "}
                          <strong className="font-medium text-slate-900">
                            {entry.actorEmail ?? entry.actorUserId ?? "System"}
                          </strong>
                        </span>
                      </div>
                      <div className="flex items-center gap-3">
                        <time className="text-xs text-slate-500">
                          {new Date(entry.createdAt).toLocaleString()}
                        </time>
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedAuditId(isExpanded ? null : entry.id)
                          }
                          className="text-xs font-medium text-slate-700 underline hover:text-slate-900"
                        >
                          {isExpanded ? "Hide Diff" : "View Before / After"}
                        </button>
                      </div>
                    </div>

                    {isExpanded && (
                      <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
                        <div>
                          <p className="mb-1 text-xs font-semibold text-slate-600">
                            Before
                          </p>
                          <pre className="max-h-64 overflow-auto rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-[11px] text-slate-700">
                            {JSON.stringify(entry.before, null, 2)}
                          </pre>
                        </div>
                        <div>
                          <p className="mb-1 text-xs font-semibold text-slate-600">
                            After
                          </p>
                          <pre className="max-h-64 overflow-auto rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-[11px] text-slate-700">
                            {JSON.stringify(entry.after, null, 2)}
                          </pre>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
