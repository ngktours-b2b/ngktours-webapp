"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import {
  saveTourAvailabilityAction,
  saveTourPricingAction,
  switchTourToCustomAvailabilityAction,
} from "@/app/cmsadmin/dashboard/content/tours/[id]/pricing-availability/actions";
import { PriceConverter33To45Modal } from "@/components/cms/PriceConverter33To45Modal";
import { MaterialIcon } from "@/components/ui/MaterialIcon";
import type { Converted45PricingResult } from "@/lib/engines/pricing/price-converter-33-to-45";
import { COMMON_TIMEZONES } from "@/lib/engines/settings-validation";
import {
  applyTourMatrixPasteUpdates,
  formatTourMatrixRangeForClipboard,
  planTourMatrixPaste,
  TOUR_MATRIX_ROW_ORDER,
  type TourMatrixCellCoord,
  type TourMatrixPaxType,
} from "@/lib/engines/tour-pricing-clipboard";
import type { TourPricingAvailabilityState } from "@/lib/engines/tour-settings-loader";
import type {
  CancellationChargeType,
  GlobalAvailabilityDefaultsPayload,
  GlobalAvailabilityPeriodRule,
  GlobalAvailabilityPeriodStatus,
  GlobalDateRangeClosureRule,
  GlobalPriceAdjustmentRule,
  GlobalRecurringAvailabilityRule,
  TourDiscountRule,
  TourExtraItem,
  TourPassengerTypesConfig,
  UpsertCancellationPolicyWindowInput,
} from "@/types/booking-engine";

interface Props {
  initialState: TourPricingAvailabilityState;
}

type ActiveTab = "pricing" | "extras" | "availability" | "audit";

interface EditableLevelRow {
  paxIndex: number;
  adultMajor: string;
  childMajor: string;
  infantMajor: string;
}

const WEEKDAY_OPTIONS: ReadonlyArray<{ value: number; short: string; label: string }> = [
  { value: 1, short: "Mon", label: "Monday" },
  { value: 2, short: "Tue", label: "Tuesday" },
  { value: 3, short: "Wed", label: "Wednesday" },
  { value: 4, short: "Thu", label: "Thursday" },
  { value: 5, short: "Fri", label: "Friday" },
  { value: 6, short: "Sat", label: "Saturday" },
  { value: 7, short: "Sun", label: "Sunday" },
];

const MONTH_OPTIONS: ReadonlyArray<{ value: number; short: string }> = [
  { value: 1, short: "Jan" },
  { value: 2, short: "Feb" },
  { value: 3, short: "Mar" },
  { value: 4, short: "Apr" },
  { value: 5, short: "May" },
  { value: 6, short: "Jun" },
  { value: 7, short: "Jul" },
  { value: 8, short: "Aug" },
  { value: 9, short: "Sep" },
  { value: 10, short: "Oct" },
  { value: 11, short: "Nov" },
  { value: 12, short: "Dec" },
];

function toggleInt(list: number[], value: number): number[] {
  return list.includes(value)
    ? list.filter((i) => i !== value)
    : [...list, value].sort((a, b) => a - b);
}

function bpsToPct(bps: number | null | undefined): string {
  if (bps === null || bps === undefined || !Number.isFinite(bps)) return "0";
  return (bps / 100).toString();
}

function pctToBps(input: string): number {
  const num = Number(input);
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.round(num * 100);
}

function minorToMajor(minor: number | null | undefined): string {
  if (minor === null || minor === undefined || !Number.isFinite(minor)) return "";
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

function buildLevelRows(
  count: number,
  existing: TourPricingAvailabilityState["pricingLevels"],
): EditableLevelRow[] {
  const byPax = new Map(existing.map((lvl) => [lvl.paxIndex, lvl]));
  const rows: EditableLevelRow[] = [];
  for (let i = 1; i <= count; i += 1) {
    const found = byPax.get(i);
    rows.push({
      paxIndex: i,
      adultMajor: found ? minorToMajor(found.adultPriceMinor) : "",
      childMajor: found ? minorToMajor(found.childPriceMinor) : "",
      infantMajor: found ? minorToMajor(found.infantPriceMinor) : "0.00",
    });
  }
  return rows;
}

export function TourPricingAvailabilityClient({ initialState }: Props) {
  const tour = initialState.tour!;
  const [activeTab, setActiveTab] = useState<ActiveTab>("pricing");
  const [isPending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const [globalDefaults, setGlobalDefaults] = useState(
    initialState.globalDefaults,
  );
  const [currencies] = useState(initialState.currencies);
  const [migrationPending] = useState(initialState.migrationPending);
  const [auditLogs, setAuditLogs] = useState(initialState.recentAuditLogs);
  const [expandedAuditId, setExpandedAuditId] = useState<string | null>(null);

  // --- Pricing state ---
  const initCfg = initialState.pricingConfig;
  const [pricingActive, setPricingActive] = useState(initCfg?.isActive ?? true);
  const [useGlobalPricing, setUseGlobalPricing] = useState(
    initCfg?.useGlobalDefaults ?? true,
  );
  const [currencyCode, setCurrencyCode] = useState(
    initCfg?.currencyCode ?? initialState.globalDefaults.currencyCode,
  );
  const [taxRatePercent, setTaxRatePercent] = useState(
    bpsToPct(initCfg?.taxRateBps ?? initialState.globalDefaults.taxRateBps),
  );
  const [taxInclusive, setTaxInclusive] = useState(
    initCfg?.taxInclusive ?? initialState.globalDefaults.taxInclusive,
  );
  const [levelCountOverride, setLevelCountOverride] = useState<string>(
    initCfg?.tourPricingLevelCount !== null &&
      initCfg?.tourPricingLevelCount !== undefined
      ? String(initCfg.tourPricingLevelCount)
      : "",
  );
  const effectiveLevelCount = Math.max(
    1,
    Math.min(
      500,
      Number(levelCountOverride) || globalDefaults.tourPricingLevels || 45,
    ),
  );
  const [levelRows, setLevelRows] = useState<EditableLevelRow[]>(() =>
    buildLevelRows(effectiveLevelCount, initialState.pricingLevels),
  );
  const [matrixSelection, setMatrixSelection] = useState<{
    start: TourMatrixCellCoord;
    end: TourMatrixCellCoord;
  } | null>(null);
  const [isSelectingMatrix, setIsSelectingMatrix] = useState(false);
  const [matrixClipboardNote, setMatrixClipboardNote] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [converterOpen, setConverterOpen] = useState(false);
  const [isRefundable, setIsRefundable] = useState<boolean>(
    initCfg?.isRefundable ?? initialState.globalDefaults.isRefundable,
  );
  const [useGlobalCancelPolicy, setUseGlobalCancelPolicy] = useState<boolean>(
    initCfg?.useGlobalCancellationPolicy ?? true,
  );
  const [cancelWindows, setCancelWindows] = useState<
    UpsertCancellationPolicyWindowInput[]
  >(
    initialState.tourCancellationWindows.map((w) => ({
      hoursBeforeStart: w.hoursBeforeStart,
      chargeType: w.chargeType,
      chargePercentageBps: w.chargePercentageBps,
      chargeFixedMinor: w.chargeFixedMinor,
      currencyCode: w.currencyCode,
      description: w.description,
      sortOrder: w.sortOrder,
      isActive: w.isActive,
    })),
  );

  // Override settings (passenger types, adjustments, discount, extras)
  const [passengerTypes, setPassengerTypes] = useState<TourPassengerTypesConfig>(
    initialState.overrideSettings.passengerTypes,
  );
  const [useGlobalAdjustments, setUseGlobalAdjustments] = useState<boolean>(
    initialState.overrideSettings.useGlobalAdjustments,
  );
  const [priceAdjustments, setPriceAdjustments] = useState<
    GlobalPriceAdjustmentRule[]
  >(initialState.overrideSettings.priceAdjustments);
  const [discount, setDiscount] = useState<TourDiscountRule | null>(
    initialState.overrideSettings.discount,
  );
  const [extras, setExtras] = useState<TourExtraItem[]>(
    initialState.overrideSettings.extras,
  );
  const [cardReferencePaxTierOverrideEnabled, setCardReferencePaxTierOverrideEnabled] =
    useState(
      initialState.overrideSettings.cardReferencePaxTierOverrideEnabled === true,
    );
  const [cardReferencePaxTier, setCardReferencePaxTier] = useState(
    initialState.overrideSettings.cardReferencePaxTier != null
      ? String(initialState.overrideSettings.cardReferencePaxTier)
      : "",
  );
  const [globalTourCardReferencePaxTier, setGlobalTourCardReferencePaxTier] =
    useState(initialState.globalTourCardReferencePaxTier);

  // --- Availability state ---
  const initAvail = initialState.availabilityConfig;
  const [availActive, setAvailActive] = useState(initAvail?.isActive ?? true);
  const [useGlobalAvail, setUseGlobalAvail] = useState(
    initAvail?.useGlobalDefaults ?? true,
  );
  const [customTimezone, setCustomTimezone] = useState(
    initAvail?.timezone ?? initialState.globalDefaults.timezone,
  );
  const [customCutoffHours, setCustomCutoffHours] = useState(
    initAvail?.cutoffHours ?? initialState.globalDefaults.cutoffHours,
  );
  const [customAvailability, setCustomAvailability] =
    useState<GlobalAvailabilityDefaultsPayload>(initialState.customAvailability);

  function syncFromState(next: TourPricingAvailabilityState) {
    setGlobalDefaults(next.globalDefaults);
    setAuditLogs(next.recentAuditLogs);

    const cfg = next.pricingConfig;
    setPricingActive(cfg?.isActive ?? true);
    setUseGlobalPricing(cfg?.useGlobalDefaults ?? true);
    setCurrencyCode(cfg?.currencyCode ?? next.globalDefaults.currencyCode);
    setTaxRatePercent(bpsToPct(cfg?.taxRateBps ?? next.globalDefaults.taxRateBps));
    setTaxInclusive(cfg?.taxInclusive ?? next.globalDefaults.taxInclusive);
    const nextOverrideStr =
      cfg?.tourPricingLevelCount !== null && cfg?.tourPricingLevelCount !== undefined
        ? String(cfg.tourPricingLevelCount)
        : "";
    setLevelCountOverride(nextOverrideStr);
    const nextCount = Math.max(
      1,
      Math.min(
        500,
        cfg?.tourPricingLevelCount ?? next.globalDefaults.tourPricingLevels ?? 45,
      ),
    );
    setLevelRows(buildLevelRows(nextCount, next.pricingLevels));
    setIsRefundable(cfg?.isRefundable ?? next.globalDefaults.isRefundable);
    setUseGlobalCancelPolicy(cfg?.useGlobalCancellationPolicy ?? true);
    setCancelWindows(
      next.tourCancellationWindows.map((w) => ({
        hoursBeforeStart: w.hoursBeforeStart,
        chargeType: w.chargeType,
        chargePercentageBps: w.chargePercentageBps,
        chargeFixedMinor: w.chargeFixedMinor,
        currencyCode: w.currencyCode,
        description: w.description,
        sortOrder: w.sortOrder,
        isActive: w.isActive,
      })),
    );
    setPassengerTypes(next.overrideSettings.passengerTypes);
    setUseGlobalAdjustments(next.overrideSettings.useGlobalAdjustments);
    setPriceAdjustments(next.overrideSettings.priceAdjustments);
    setDiscount(next.overrideSettings.discount);
    setExtras(next.overrideSettings.extras);
    setCardReferencePaxTierOverrideEnabled(
      next.overrideSettings.cardReferencePaxTierOverrideEnabled === true,
    );
    setCardReferencePaxTier(
      next.overrideSettings.cardReferencePaxTier != null
        ? String(next.overrideSettings.cardReferencePaxTier)
        : "",
    );
    setGlobalTourCardReferencePaxTier(next.globalTourCardReferencePaxTier);

    const av = next.availabilityConfig;
    setAvailActive(av?.isActive ?? true);
    setUseGlobalAvail(av?.useGlobalDefaults ?? true);
    setCustomTimezone(av?.timezone ?? next.globalDefaults.timezone);
    setCustomCutoffHours(av?.cutoffHours ?? next.globalDefaults.cutoffHours);
    setCustomAvailability(next.customAvailability);
  }

  function handleLevelCountChange(rawVal: string) {
    setLevelCountOverride(rawVal);
    const parsed = Number(rawVal);
    const nextCount =
      rawVal.trim() === ""
        ? globalDefaults.tourPricingLevels || 45
        : Number.isInteger(parsed) && parsed >= 1 && parsed <= 500
          ? parsed
          : effectiveLevelCount;

    setLevelRows((prev) => {
      const byPax = new Map(prev.map((r) => [r.paxIndex, r]));
      const next: EditableLevelRow[] = [];
      for (let i = 1; i <= nextCount; i += 1) {
        next.push(
          byPax.get(i) ?? {
            paxIndex: i,
            adultMajor: "",
            childMajor: "",
            infantMajor: "0.00",
          },
        );
      }
      return next;
    });
  }

  const isCellSelected = (paxType: TourMatrixPaxType, paxIndex: number): boolean => {
    if (!matrixSelection) return false;
    const r = TOUR_MATRIX_ROW_ORDER.indexOf(paxType);
    const r1 = TOUR_MATRIX_ROW_ORDER.indexOf(matrixSelection.start.paxType);
    const r2 = TOUR_MATRIX_ROW_ORDER.indexOf(matrixSelection.end.paxType);
    const minR = Math.min(r1, r2);
    const maxR = Math.max(r1, r2);
    const minC = Math.min(matrixSelection.start.paxIndex, matrixSelection.end.paxIndex);
    const maxC = Math.max(matrixSelection.start.paxIndex, matrixSelection.end.paxIndex);
    return r >= minR && r <= maxR && paxIndex >= minC && paxIndex <= maxC;
  };

  const hasMultiCellSelection = Boolean(
    matrixSelection &&
      (matrixSelection.start.paxType !== matrixSelection.end.paxType ||
        matrixSelection.start.paxIndex !== matrixSelection.end.paxIndex),
  );

  const handleMatrixCellMouseDown = (
    event: React.MouseEvent,
    paxType: TourMatrixPaxType,
    paxIndex: number,
  ) => {
    if (event.shiftKey && matrixSelection) {
      event.preventDefault();
      setMatrixSelection({ start: matrixSelection.start, end: { paxType, paxIndex } });
      return;
    }
    setMatrixSelection({ start: { paxType, paxIndex }, end: { paxType, paxIndex } });
    setIsSelectingMatrix(true);
  };

  const handleMatrixCellMouseEnter = (
    paxType: TourMatrixPaxType,
    paxIndex: number,
  ) => {
    if (!isSelectingMatrix || !matrixSelection) return;
    setMatrixSelection((prev) =>
      prev ? { start: prev.start, end: { paxType, paxIndex } } : null,
    );
  };

  const copyMatrixRange = async (
    start: TourMatrixCellCoord,
    end: TourMatrixCellCoord,
    label: string,
  ) => {
    const tsv = formatTourMatrixRangeForClipboard({ rows: levelRows, start, end });
    if (!tsv) return;
    try {
      await navigator.clipboard.writeText(tsv);
      setMatrixClipboardNote({
        type: "success",
        text: `Copied ${label} in Excel-compatible format.`,
      });
    } catch {
      setMatrixClipboardNote({
        type: "error",
        text: "Clipboard access was blocked by the browser. Use Ctrl+C while cells are selected.",
      });
    }
  };

  const handleMatrixKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "c") {
      if (matrixSelection && hasMultiCellSelection) {
        event.preventDefault();
        void copyMatrixRange(
          matrixSelection.start,
          matrixSelection.end,
          "selected range",
        );
      }
    }
  };

  const handleMatrixCellPaste = (
    event: React.ClipboardEvent<HTMLInputElement>,
    paxType: TourMatrixPaxType,
    paxIndex: number,
  ) => {
    const rawText = event.clipboardData.getData("text/plain");
    if (!rawText) return;

    event.preventDefault();
    const plan = planTourMatrixPaste({
      rawText,
      rows: levelRows,
      anchor: { paxType, paxIndex },
      allowChildren: passengerTypes.allowChildren,
      allowInfants: passengerTypes.allowInfants,
    });

    if (plan.gridRows === 0 || plan.gridCols === 0) return;

    if (plan.issues.length > 0) {
      const first = plan.issues[0];
      const extra =
        plan.issues.length > 1
          ? ` (+${plan.issues.length - 1} more issue${plan.issues.length - 1 === 1 ? "" : "s"})`
          : "";
      setMatrixClipboardNote({
        type: "error",
        text: `Paste blocked: ${first.targetLabel} ("${first.rawValue}") — ${first.reason}${extra}`,
      });
      return;
    }

    if (plan.updates.length === 0) {
      setMatrixClipboardNote({
        type: "success",
        text: "Pasted range contained only blank cells. Existing prices were preserved.",
      });
      return;
    }

    setLevelRows((prev) => applyTourMatrixPasteUpdates(prev, plan.updates));
    setMatrixClipboardNote({
      type: "success",
      text: `Pasted ${plan.updates.length} price cell${plan.updates.length === 1 ? "" : "s"}${
        plan.emptyCount > 0
          ? ` (${plan.emptyCount} blank cell${plan.emptyCount === 1 ? "" : "s"} preserved)`
          : ""
      }. Click "Save Pricing Configuration" to persist changes.`,
    });
  };

  const handleApplyConverterResult = (result: Converted45PricingResult) => {
    const appliedLimit = Math.min(45, levelRows.length);
    setLevelRows((prev) =>
      prev.map((row) => {
        if (row.paxIndex < 1 || row.paxIndex > 45) return row;
        return {
          ...row,
          adultMajor: result.adultFormatted[row.paxIndex - 1] ?? row.adultMajor,
          childMajor: passengerTypes.allowChildren
            ? (result.childFormatted[row.paxIndex - 1] ?? row.childMajor)
            : row.childMajor,
        };
      }),
    );
    setMatrixClipboardNote({
      type: "success",
      text: `Applied 33+33 → 45+45 converted prices to levels 1–${appliedLimit} (${
        passengerTypes.allowChildren ? "Adult & Child" : "Adult"
      }). Infant prices were unchanged. Click "Save Pricing Configuration" to persist.`,
    });
  };

  function handleSavePricing() {
    setFeedback(null);
    // Only submit rows where the operator manually entered an Adult or Child price
    const filledLevels = levelRows
      .filter((r) => r.adultMajor.trim() !== "" || r.childMajor.trim() !== "")
      .map((r) => ({
        paxIndex: r.paxIndex,
        adultPriceMinor: majorToMinor(r.adultMajor || "0"),
        childPriceMinor: majorToMinor(r.childMajor || "0"),
        infantPriceMinor: majorToMinor(r.infantMajor || "0"),
      }));

    startTransition(async () => {
      const res = await saveTourPricingAction(tour.id, {
        isActive: pricingActive,
        useGlobalDefaults: useGlobalPricing,
        currencyCode: useGlobalPricing ? null : currencyCode,
        taxRateBps: useGlobalPricing ? null : pctToBps(taxRatePercent),
        taxInclusive: useGlobalPricing ? null : taxInclusive,
        tourPricingLevelCount:
          levelCountOverride.trim() === "" ? null : Number(levelCountOverride),
        isRefundable,
        useGlobalCancellationPolicy: useGlobalCancelPolicy,
        overrideSettings: {
          passengerTypes,
          useGlobalAdjustments,
          priceAdjustments,
          discount,
          extras,
          cardReferencePaxTierOverrideEnabled,
          cardReferencePaxTier: cardReferencePaxTierOverrideEnabled
            ? Number(cardReferencePaxTier)
            : null,
        },
        levels: filledLevels,
        cancellationWindows: useGlobalCancelPolicy ? [] : cancelWindows,
      });

      if (!res.ok) {
        setFeedback({
          type: "error",
          text: res.error ?? "Unable to save tour pricing.",
        });
        return;
      }
      if (res.state) syncFromState(res.state);
      setFeedback({
        type: "success",
        text: res.message ?? "Tour pricing saved.",
      });
    });
  }

  function handleSwitchToCustomAvailability() {
    setFeedback(null);
    startTransition(async () => {
      const res = await switchTourToCustomAvailabilityAction(tour.id);
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: res.error ?? "Unable to switch to custom availability.",
        });
        return;
      }
      if (res.state) syncFromState(res.state);
      setFeedback({
        type: "success",
        text: res.message ?? "Switched to custom availability.",
      });
    });
  }

  function handleRestoreGlobalAvailability() {
    setFeedback(null);
    startTransition(async () => {
      const res = await saveTourAvailabilityAction(tour.id, {
        isActive: availActive,
        useGlobalDefaults: true,
      });
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: res.error ?? "Unable to restore global availability.",
        });
        return;
      }
      if (res.state) syncFromState(res.state);
      setFeedback({
        type: "success",
        text: res.message ?? "Restored global availability inheritance.",
      });
    });
  }

  function handleSaveCustomAvailability() {
    setFeedback(null);
    startTransition(async () => {
      const res = await saveTourAvailabilityAction(tour.id, {
        isActive: availActive,
        useGlobalDefaults: false,
        timezone: customTimezone,
        cutoffHours: Number(customCutoffHours),
        customAvailability,
      });
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: res.error ?? "Unable to save custom availability.",
        });
        return;
      }
      if (res.state) syncFromState(res.state);
      setFeedback({
        type: "success",
        text: res.message ?? "Custom availability saved.",
      });
    });
  }

  const effectiveCurrency = useGlobalPricing
    ? globalDefaults.currencyCode
    : currencyCode;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="flex items-center gap-3">
          <Link
            href={`/cmsadmin/dashboard/content/tours/${tour.id}`}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <MaterialIcon name="arrow_back" className="text-[16px]" />
            <span>Back to Tour Content</span>
          </Link>
          <div>
            <h1 className="text-lg font-semibold text-slate-900">
              Pricing &amp; Availability — {tour.title}
            </h1>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs">
              <span
                className={`rounded-md px-2 py-0.5 font-medium ${
                  useGlobalPricing
                    ? "bg-blue-50 text-blue-800"
                    : "bg-purple-50 text-purple-800"
                }`}
              >
                Pricing: {useGlobalPricing ? "Inheriting Global Defaults" : "Tour Override"}
              </span>
              <span
                className={`rounded-md px-2 py-0.5 font-medium ${
                  useGlobalAvail
                    ? "bg-emerald-50 text-emerald-800"
                    : "bg-amber-50 text-amber-800"
                }`}
              >
                Availability:{" "}
                {useGlobalAvail ? "Inheriting Global Availability" : "Custom Independent"}
              </span>
            </div>
          </div>
        </div>
      </div>

      {migrationPending && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          Apply <code className="font-mono text-xs">database-ngk-patch.sql</code> in
          Supabase SQL Editor before saving pricing or availability changes.
        </div>
      )}

      {feedback && (
        <div
          role="status"
          className={`flex items-start gap-2 rounded-xl border p-4 text-sm ${
            feedback.type === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : "border-rose-200 bg-rose-50 text-rose-900"
          }`}
        >
          <MaterialIcon
            name={feedback.type === "success" ? "check_circle" : "error"}
            className="mt-0.5 text-[18px]"
          />
          <p className="font-medium">{feedback.text}</p>
        </div>
      )}

      {/* Tabs */}
      <div className="border-b border-slate-200">
        <nav className="-mb-px flex flex-wrap gap-6" aria-label="Tour pricing tabs">
          {(
            [
              { id: "pricing", label: "Tour Pricing", icon: "payments" },
              { id: "extras", label: `Extras (${extras.length})`, icon: "add_box" },
              { id: "availability", label: "Tour Availability", icon: "event_available" },
              { id: "audit", label: `Audit History (${auditLogs.length})`, icon: "history" },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setActiveTab(tab.id);
                setFeedback(null);
              }}
              className={`inline-flex items-center gap-2 border-b-2 pb-3 text-sm font-medium transition-colors ${
                activeTab === tab.id
                  ? "border-slate-900 text-slate-900"
                  : "border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-700"
              }`}
            >
              <MaterialIcon name={tab.icon} className="text-[18px]" />
              <span>{tab.label}</span>
            </button>
          ))}
        </nav>
      </div>

      {/* =================================================================== */}
      {/* TAB 1: TOUR PRICING                                                 */}
      {/* =================================================================== */}
      {activeTab === "pricing" && (
        <div className="space-y-6">
          {/* Global Inheritance vs Override */}
          <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Global Inheritance &amp; Base Pricing Settings
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                  Null/unset tour fields inherit global defaults automatically.
                  Current global defaults: {globalDefaults.currencyCode},{" "}
                  {bpsToPct(globalDefaults.taxRateBps)}% tax (
                  {globalDefaults.taxInclusive ? "inclusive" : "exclusive"}),{" "}
                  {globalDefaults.tourPricingLevels} levels.
                </p>
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={pricingActive}
                  onChange={(e) => setPricingActive(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300"
                />
                <span>Pricing Active</span>
              </label>
            </div>

            <div className="flex flex-wrap gap-4 rounded-lg border border-slate-200 bg-slate-50 p-3.5">
              <label className="inline-flex items-center gap-2 text-sm font-medium text-slate-800">
                <input
                  type="radio"
                  name="pricing-inherit"
                  checked={useGlobalPricing}
                  onChange={() => setUseGlobalPricing(true)}
                  className="h-4 w-4"
                />
                <span>Inherit Global Currency &amp; Tax Defaults</span>
              </label>
              <label className="inline-flex items-center gap-2 text-sm font-medium text-slate-800">
                <input
                  type="radio"
                  name="pricing-inherit"
                  checked={!useGlobalPricing}
                  onChange={() => setUseGlobalPricing(false)}
                  className="h-4 w-4"
                />
                <span>Override Currency &amp; Tax for This Tour</span>
              </label>
            </div>

            {!useGlobalPricing && (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Tour Currency Override
                  </label>
                  <select
                    value={currencyCode}
                    onChange={(e) => setCurrencyCode(e.target.value)}
                    className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    {currencies.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.code} — {c.name} ({c.symbol})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Tax / VAT Rate Override (%)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step="0.01"
                    value={taxRatePercent}
                    onChange={(e) => setTaxRatePercent(e.target.value)}
                    className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div className="flex items-end pb-2">
                  <label className="inline-flex items-center gap-2 text-sm text-slate-700">
                    <input
                      type="checkbox"
                      checked={taxInclusive}
                      onChange={(e) => setTaxInclusive(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300"
                    />
                    <span>Prices include tax</span>
                  </label>
                </div>
              </div>
            )}

            {/* Passenger Types */}
            <div className="border-t border-slate-100 pt-4">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                Allowed Passenger Types
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                Adults are mandatory (children cannot book without at least 1 adult).
                Infants default to $0 and never affect the pricing index.
              </p>
              <div className="mt-2.5 flex flex-wrap gap-5">
                <label className="inline-flex items-center gap-2 text-sm text-slate-500">
                  <input type="checkbox" checked disabled className="h-4 w-4" />
                  <span>Adults (Required)</span>
                </label>
                <label className="inline-flex items-center gap-2 text-sm text-slate-800">
                  <input
                    type="checkbox"
                    checked={passengerTypes.allowChildren}
                    onChange={(e) =>
                      setPassengerTypes((p) => ({
                        ...p,
                        allowChildren: e.target.checked,
                      }))
                    }
                    className="h-4 w-4 rounded border-slate-300"
                  />
                  <span>Children</span>
                </label>
                <label className="inline-flex items-center gap-2 text-sm text-slate-800">
                  <input
                    type="checkbox"
                    checked={passengerTypes.allowInfants}
                    onChange={(e) =>
                      setPassengerTypes((p) => ({
                        ...p,
                        allowInfants: e.target.checked,
                      }))
                    }
                    className="h-4 w-4 rounded border-slate-300"
                  />
                  <span>Infants (initially $0)</span>
                </label>
              </div>
            </div>

            {/* Tour card reference pax tier override (display-only) */}
            <div className="border-t border-slate-100 pt-4">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                Override Tour Card Reference Pax Tier
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                Controls only the storefront tour card “From” unit price. Does not
                change booking quotes or the price matrix. Default inherits Tour
                Manager → Tours Setting ({globalTourCardReferencePaxTier}).
              </p>
              <div className="mt-2.5 flex flex-wrap items-end gap-4">
                <label className="inline-flex items-center gap-2 text-sm text-slate-800">
                  <input
                    type="checkbox"
                    checked={cardReferencePaxTierOverrideEnabled}
                    onChange={(e) =>
                      setCardReferencePaxTierOverrideEnabled(e.target.checked)
                    }
                    className="h-4 w-4 rounded border-slate-300"
                  />
                  <span>Enable override</span>
                </label>
                <div className="w-40">
                  <label className="block text-xs font-medium text-slate-700">
                    Override pax tier
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={500}
                    step={1}
                    disabled={!cardReferencePaxTierOverrideEnabled}
                    value={cardReferencePaxTier}
                    onChange={(e) => setCardReferencePaxTier(e.target.value)}
                    className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50 disabled:text-slate-400"
                  />
                </div>
                <p className="text-xs text-slate-600 pb-2">
                  Effective reference pax tier:{" "}
                  <span className="font-semibold text-slate-900">
                    {cardReferencePaxTierOverrideEnabled &&
                    Number.isInteger(Number(cardReferencePaxTier)) &&
                    Number(cardReferencePaxTier) >= 1
                      ? Number(cardReferencePaxTier)
                      : globalTourCardReferencePaxTier}
                  </span>
                </p>
              </div>
              {(() => {
                const effective =
                  cardReferencePaxTierOverrideEnabled &&
                  Number.isInteger(Number(cardReferencePaxTier)) &&
                  Number(cardReferencePaxTier) >= 1
                    ? Number(cardReferencePaxTier)
                    : globalTourCardReferencePaxTier;
                const hasLevel = levelRows.some(
                  (row) =>
                    row.paxIndex === effective &&
                    row.adultMajor.trim() !== "" &&
                    Number(row.adultMajor) >= 0,
                );
                if (hasLevel) return null;
                return (
                  <p className="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                    No stored Adult price exists at pax tier {effective} in this
                    tour’s matrix. Tour cards will not invent a price for that
                    tier until it is configured.
                  </p>
                );
              })()}
            </div>
          </section>

          {/* Adult 1-N / Child 1-N Manual Per-Person Pricing Table */}
          <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Base Passenger Pricing (Adult 1–{effectiveLevelCount} &amp; Child 1–
                  {effectiveLevelCount})
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                  Enter exact per-person prices manually (no auto-calculated tiers).
                  Adult quantity determines the price index for both adults and
                  children (e.g. 5 adults + 2 children uses Adult 5 and Child 5).
                </p>
              </div>
              <div className="w-56">
                <label className="block text-xs font-medium text-slate-700">
                  Pricing Levels Override (1–500, blank = global{" "}
                  {globalDefaults.tourPricingLevels})
                </label>
                <input
                  type="number"
                  min={1}
                  max={500}
                  placeholder={`Global (${globalDefaults.tourPricingLevels})`}
                  value={levelCountOverride}
                  onChange={(e) => handleLevelCountChange(e.target.value)}
                  className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                />
              </div>
            </div>

            {/* Spreadsheet-style Base Passenger Pricing Matrix (matches Bulk Price Editor) */}
            <div
              className="overflow-hidden rounded-xl border border-slate-300 bg-white shadow-xs"
              onMouseUp={() => setIsSelectingMatrix(false)}
              onMouseLeave={() => setIsSelectingMatrix(false)}
              onKeyDown={handleMatrixKeyDown}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-600">
                <div className="flex flex-wrap items-center gap-3">
                  <span>
                    <strong className="text-slate-900">{effectiveLevelCount}</strong>{" "}
                    pricing level column{effectiveLevelCount === 1 ? "" : "s"}
                  </span>
                  <span className="text-slate-300">|</span>
                  <span className="font-mono text-[11px] font-semibold text-slate-700">
                    {effectiveCurrency}
                  </span>
                  <span className="text-slate-300">|</span>
                  <span className="text-[11px] text-slate-500">
                    Excel/Sheets: click any cell &amp; Ctrl+V to paste · drag or Shift+Click &amp; Ctrl+C to copy
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                  {matrixSelection ? (
                    <button
                      type="button"
                      onClick={() =>
                        void copyMatrixRange(
                          matrixSelection.start,
                          matrixSelection.end,
                          "selected cells",
                        )
                      }
                      className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                    >
                      <MaterialIcon name="content_copy" className="!text-[13px]" />
                      Copy Selection
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => setConverterOpen(true)}
                    className="inline-flex items-center gap-1 rounded border border-blue-200 bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-800 hover:bg-blue-100"
                  >
                    <MaterialIcon name="calculate" className="!text-[13px]" />
                    33+33 → 45+45 Converter
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void copyMatrixRange(
                        { paxType: "adult", paxIndex: 1 },
                        {
                          paxType: passengerTypes.allowChildren ? "child" : "adult",
                          paxIndex: effectiveLevelCount,
                        },
                        `Adult${passengerTypes.allowChildren ? " & Child" : ""} (1–${effectiveLevelCount} Pax)`,
                      )
                    }
                    className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                  >
                    <MaterialIcon name="table_chart" className="!text-[13px]" />
                    Copy All
                  </button>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="inline-block h-2.5 w-2.5 rounded-xs border border-amber-400 bg-amber-100" />
                    Unsaved edit
                  </span>
                </div>
              </div>

              {matrixClipboardNote ? (
                <div
                  className={`flex items-center justify-between gap-2 border-b px-3 py-1.5 text-xs ${
                    matrixClipboardNote.type === "error"
                      ? "border-rose-200 bg-rose-50 text-rose-800"
                      : "border-emerald-200 bg-emerald-50 text-emerald-800"
                  }`}
                >
                  <span>{matrixClipboardNote.text}</span>
                  <button
                    type="button"
                    onClick={() => setMatrixClipboardNote(null)}
                    className="text-[11px] font-medium underline opacity-80 hover:opacity-100"
                  >
                    Dismiss
                  </button>
                </div>
              ) : null}

              <div className="overflow-x-auto">
                <table className="w-max border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-800 text-white">
                      <th
                        scope="col"
                        className="sticky left-0 z-20 w-[190px] min-w-[190px] border-b border-r border-slate-600 bg-slate-800 px-3 py-1.5 text-left text-[11px] font-semibold uppercase tracking-wide"
                      >
                        Pax Type
                      </th>
                      {levelRows.map((row) => (
                        <th
                          key={row.paxIndex}
                          scope="col"
                          className="w-[68px] min-w-[68px] max-w-[76px] border-b border-r border-slate-600 px-1 py-1.5 text-center text-[11px] font-semibold tabular-nums"
                        >
                          {row.paxIndex} Pax
                        </th>
                      ))}
                    </tr>
                    <tr className="bg-emerald-100/90 text-emerald-950">
                      <th
                        scope="row"
                        className="sticky left-0 z-20 border-b border-r border-slate-300 bg-emerald-100 px-3 py-1 text-left text-[11px] font-semibold shadow-[2px_0_4px_-2px_rgba(15,23,42,0.12)]"
                      >
                        {effectiveCurrency} / person
                      </th>
                      <th
                        scope="colgroup"
                        colSpan={Math.max(levelRows.length, 1)}
                        className="border-b border-r border-slate-300 px-2 py-1 text-left text-[11px] font-semibold tracking-wide"
                      >
                        {initialState.primaryRule?.ruleName ?? "Base Tiered Pricing"} (
                        {effectiveLevelCount} level
                        {effectiveLevelCount === 1 ? "" : "s"} · {effectiveCurrency})
                      </th>
                    </tr>
                    <tr className="bg-emerald-50/90 text-emerald-950">
                      <th
                        scope="row"
                        className="sticky left-0 z-20 border-b border-r border-slate-300 bg-emerald-50 px-3 py-1 text-left text-[10px] font-semibold uppercase tracking-wide text-emerald-800 shadow-[2px_0_4px_-2px_rgba(15,23,42,0.12)]"
                      >
                        Level Index
                      </th>
                      {levelRows.map((row) => (
                        <th
                          key={row.paxIndex}
                          scope="col"
                          className="border-b border-r border-slate-300 px-2 py-1 text-center text-[11px] font-semibold tabular-nums text-emerald-950"
                        >
                          {row.paxIndex}
                        </th>
                      ))}
                    </tr>
                  </thead>

                  <tbody>
                    {/* Adult Pricing Row */}
                    <tr className="bg-white hover:bg-slate-50/60">
                      <th
                        scope="row"
                        className="sticky left-0 z-10 w-[190px] min-w-[190px] border-b border-r border-slate-300 bg-sky-50/95 px-3 py-1.5 text-left font-medium text-slate-800 shadow-[2px_0_4px_-2px_rgba(15,23,42,0.12)]"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-medium text-slate-700">
                            Adult Price
                          </span>
                          <span className="shrink-0 rounded bg-sky-100 px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-sky-900">
                            ADULT
                          </span>
                        </div>
                      </th>
                      {levelRows.map((row, idx) => {
                        const saved = initialState.pricingLevels.find(
                          (l) => l.paxIndex === row.paxIndex,
                        );
                        const savedStr = saved ? minorToMajor(saved.adultPriceMinor) : "";
                        const isChanged = row.adultMajor.trim() !== savedStr;
                        const selected = isCellSelected("adult", row.paxIndex);
                        return (
                          <td
                            key={row.paxIndex}
                            onMouseDown={(e) =>
                              handleMatrixCellMouseDown(e, "adult", row.paxIndex)
                            }
                            onMouseEnter={() =>
                              handleMatrixCellMouseEnter("adult", row.paxIndex)
                            }
                            className={`border-b border-r border-slate-300 p-0 ${
                              selected && hasMultiCellSelection
                                ? "bg-blue-50/80 ring-1 ring-inset ring-blue-400"
                                : isChanged
                                  ? "bg-amber-100/80"
                                  : "bg-white"
                            }`}
                          >
                            <input
                              type="number"
                              min={0}
                              step="0.01"
                              placeholder="—"
                              aria-label={`Adult level ${row.paxIndex} price`}
                              value={row.adultMajor}
                              onPaste={(e) =>
                                handleMatrixCellPaste(e, "adult", row.paxIndex)
                              }
                              onChange={(e) =>
                                setLevelRows((prev) =>
                                  prev.map((item, i) =>
                                    i === idx
                                      ? { ...item, adultMajor: e.target.value }
                                      : item,
                                  ),
                                )
                              }
                              className={`w-full min-w-[64px] [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none bg-transparent px-1.5 py-1.5 text-right text-[12px] tabular-nums placeholder:text-slate-300 outline-none focus:bg-blue-50/70 focus:ring-2 focus:ring-inset focus:ring-blue-500 ${
                                isChanged
                                  ? "font-semibold text-amber-950"
                                  : "text-slate-900"
                              }`}
                            />
                          </td>
                        );
                      })}
                    </tr>

                    {/* Child Pricing Row */}
                    <tr className="bg-white hover:bg-slate-50/60">
                      <th
                        scope="row"
                        className="sticky left-0 z-10 w-[190px] min-w-[190px] border-b border-r border-slate-300 bg-sky-50/95 px-3 py-1.5 text-left font-medium text-slate-800 shadow-[2px_0_4px_-2px_rgba(15,23,42,0.12)]"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-medium text-slate-700">
                            Child Price
                          </span>
                          <span className="shrink-0 rounded bg-indigo-100 px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-indigo-900">
                            CHILD
                          </span>
                        </div>
                      </th>
                      {levelRows.map((row, idx) => {
                        const saved = initialState.pricingLevels.find(
                          (l) => l.paxIndex === row.paxIndex,
                        );
                        const savedStr = saved ? minorToMajor(saved.childPriceMinor) : "";
                        const isChanged = row.childMajor.trim() !== savedStr;
                        const selected = isCellSelected("child", row.paxIndex);
                        return (
                          <td
                            key={row.paxIndex}
                            onMouseDown={(e) =>
                              handleMatrixCellMouseDown(e, "child", row.paxIndex)
                            }
                            onMouseEnter={() =>
                              handleMatrixCellMouseEnter("child", row.paxIndex)
                            }
                            className={`border-b border-r border-slate-300 p-0 ${
                              !passengerTypes.allowChildren
                                ? "bg-slate-100/70"
                                : selected && hasMultiCellSelection
                                  ? "bg-blue-50/80 ring-1 ring-inset ring-blue-400"
                                  : isChanged
                                    ? "bg-amber-100/80"
                                    : "bg-white"
                            }`}
                          >
                            <input
                              type="number"
                              min={0}
                              step="0.01"
                              placeholder="—"
                              aria-label={`Child level ${row.paxIndex} price`}
                              disabled={!passengerTypes.allowChildren}
                              value={row.childMajor}
                              onPaste={(e) =>
                                handleMatrixCellPaste(e, "child", row.paxIndex)
                              }
                              onChange={(e) =>
                                setLevelRows((prev) =>
                                  prev.map((item, i) =>
                                    i === idx
                                      ? { ...item, childMajor: e.target.value }
                                      : item,
                                  ),
                                )
                              }
                              className={`w-full min-w-[64px] [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none bg-transparent px-1.5 py-1.5 text-right text-[12px] tabular-nums placeholder:text-slate-300 outline-none focus:bg-blue-50/70 focus:ring-2 focus:ring-inset focus:ring-blue-500 disabled:cursor-not-allowed disabled:text-slate-400 ${
                                isChanged
                                  ? "font-semibold text-amber-950"
                                  : "text-slate-900"
                              }`}
                            />
                          </td>
                        );
                      })}
                    </tr>

                    {/* Infant Pricing Row */}
                    <tr className="bg-white hover:bg-slate-50/60">
                      <th
                        scope="row"
                        className="sticky left-0 z-10 w-[190px] min-w-[190px] border-b border-r border-slate-300 bg-sky-50/95 px-3 py-1.5 text-left font-medium text-slate-800 shadow-[2px_0_4px_-2px_rgba(15,23,42,0.12)]"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-medium text-slate-700">
                            Infant Price
                          </span>
                          <span className="shrink-0 rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-slate-700">
                            INFANT
                          </span>
                        </div>
                      </th>
                      {levelRows.map((row, idx) => {
                        const saved = initialState.pricingLevels.find(
                          (l) => l.paxIndex === row.paxIndex,
                        );
                        const savedStr = saved ? minorToMajor(saved.infantPriceMinor) : "0.00";
                        const isChanged = row.infantMajor.trim() !== savedStr;
                        const selected = isCellSelected("infant", row.paxIndex);
                        return (
                          <td
                            key={row.paxIndex}
                            onMouseDown={(e) =>
                              handleMatrixCellMouseDown(e, "infant", row.paxIndex)
                            }
                            onMouseEnter={() =>
                              handleMatrixCellMouseEnter("infant", row.paxIndex)
                            }
                            className={`border-b border-r border-slate-300 p-0 ${
                              !passengerTypes.allowInfants
                                ? "bg-slate-100/70"
                                : selected && hasMultiCellSelection
                                  ? "bg-blue-50/80 ring-1 ring-inset ring-blue-400"
                                  : isChanged
                                    ? "bg-amber-100/80"
                                    : "bg-white"
                            }`}
                          >
                            <input
                              type="number"
                              min={0}
                              step="0.01"
                              placeholder="—"
                              aria-label={`Infant level ${row.paxIndex} price`}
                              disabled={!passengerTypes.allowInfants}
                              value={row.infantMajor}
                              onPaste={(e) =>
                                handleMatrixCellPaste(e, "infant", row.paxIndex)
                              }
                              onChange={(e) =>
                                setLevelRows((prev) =>
                                  prev.map((item, i) =>
                                    i === idx
                                      ? { ...item, infantMajor: e.target.value }
                                      : item,
                                  ),
                                )
                              }
                              className={`w-full min-w-[64px] [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none bg-transparent px-1.5 py-1.5 text-right text-[12px] tabular-nums placeholder:text-slate-300 outline-none focus:bg-blue-50/70 focus:ring-2 focus:ring-inset focus:ring-blue-500 disabled:cursor-not-allowed disabled:text-slate-400 ${
                                isChanged
                                  ? "font-semibold text-amber-950"
                                  : "text-slate-900"
                              }`}
                            />
                          </td>
                        );
                      })}
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

            <PriceConverter33To45Modal
              open={converterOpen}
              targetLabel={tour.title}
              currencyCode={effectiveCurrency}
              onApply={handleApplyConverterResult}
              onClose={() => setConverterOpen(false)}
            />
          </section>

          {/* Peak-Day & Seasonal Adjustments */}
          <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Peak-Day &amp; Seasonal Price Adjustments
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                  Inherit global adjustments (
                  {globalDefaults.pricingDefaults.priceAdjustments.length} rules
                  configured globally) or define tour-specific overrides.
                </p>
              </div>
              {!useGlobalAdjustments && (
                <button
                  type="button"
                  onClick={() =>
                    setPriceAdjustments((prev) => [
                      ...prev,
                      {
                        id: createId("tadj"),
                        name: "Tour Peak Surcharge",
                        kind: "peak_day",
                        valueType: "percentage",
                        direction: "increase",
                        percentageBps: 1000,
                        fixedAmountMinor: null,
                        startDate: null,
                        endDate: null,
                        weekdays: [5, 6],
                        months: [],
                        isActive: true,
                      },
                    ])
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <MaterialIcon name="add" className="text-[16px]" />
                  <span>Add Tour Adjustment</span>
                </button>
              )}
            </div>

            <div className="flex flex-wrap gap-4 rounded-lg border border-slate-200 bg-slate-50 p-3.5">
              <label className="inline-flex items-center gap-2 text-sm font-medium text-slate-800">
                <input
                  type="radio"
                  name="adj-inherit"
                  checked={useGlobalAdjustments}
                  onChange={() => setUseGlobalAdjustments(true)}
                  className="h-4 w-4"
                />
                <span>Inherit Global Peak/Seasonal Adjustments</span>
              </label>
              <label className="inline-flex items-center gap-2 text-sm font-medium text-slate-800">
                <input
                  type="radio"
                  name="adj-inherit"
                  checked={!useGlobalAdjustments}
                  onChange={() => setUseGlobalAdjustments(false)}
                  className="h-4 w-4"
                />
                <span>Use Tour-Specific Adjustments</span>
              </label>
            </div>

            {!useGlobalAdjustments && priceAdjustments.length > 0 && (
              <div className="space-y-3">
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
                            setPriceAdjustments((prev) =>
                              prev.map((r, i) =>
                                i === idx ? { ...r, name: e.target.value } : r,
                              ),
                            )
                          }
                          className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                        />
                      </div>
                      <div className="md:col-span-2">
                        <label className="block text-xs font-medium text-slate-600">
                          Kind
                        </label>
                        <select
                          value={rule.kind}
                          onChange={(e) =>
                            setPriceAdjustments((prev) =>
                              prev.map((r, i) =>
                                i === idx
                                  ? {
                                      ...r,
                                      kind: e.target.value as "peak_day" | "seasonal",
                                    }
                                  : r,
                              ),
                            )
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
                            setPriceAdjustments((prev) =>
                              prev.map((r, i) =>
                                i === idx
                                  ? {
                                      ...r,
                                      direction: e.target.value as
                                        | "increase"
                                        | "decrease",
                                    }
                                  : r,
                              ),
                            )
                          }
                          className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                        >
                          <option value="increase">Increase (+)</option>
                          <option value="decrease">Decrease (-)</option>
                        </select>
                      </div>
                      <div className="md:col-span-2">
                        <label className="block text-xs font-medium text-slate-600">
                          Type
                        </label>
                        <select
                          value={rule.valueType}
                          onChange={(e) => {
                            const next = e.target.value as
                              | "percentage"
                              | "fixed_amount";
                            setPriceAdjustments((prev) =>
                              prev.map((r, i) =>
                                i === idx
                                  ? {
                                      ...r,
                                      valueType: next,
                                      percentageBps: next === "percentage" ? 1000 : null,
                                      fixedAmountMinor:
                                        next === "fixed_amount" ? 0 : null,
                                    }
                                  : r,
                              ),
                            );
                          }}
                          className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                        >
                          <option value="percentage">Percentage (%)</option>
                          <option value="fixed_amount">
                            Fixed ({effectiveCurrency})
                          </option>
                        </select>
                      </div>
                      <div className="md:col-span-2">
                        <label className="block text-xs font-medium text-slate-600">
                          Value
                        </label>
                        {rule.valueType === "percentage" ? (
                          <input
                            type="number"
                            min={0}
                            step="0.01"
                            value={bpsToPct(rule.percentageBps)}
                            onChange={(e) =>
                              setPriceAdjustments((prev) =>
                                prev.map((r, i) =>
                                  i === idx
                                    ? { ...r, percentageBps: pctToBps(e.target.value) }
                                    : r,
                                ),
                              )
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
                              setPriceAdjustments((prev) =>
                                prev.map((r, i) =>
                                  i === idx
                                    ? {
                                        ...r,
                                        fixedAmountMinor: majorToMinor(e.target.value),
                                      }
                                    : r,
                                ),
                              )
                            }
                            className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                          />
                        )}
                      </div>
                      <div className="flex items-end justify-end md:col-span-1">
                        <button
                          type="button"
                          onClick={() =>
                            setPriceAdjustments((prev) =>
                              prev.filter((_, i) => i !== idx),
                            )
                          }
                          aria-label={`Remove adjustment ${rule.name}`}
                          className="rounded-lg p-1.5 text-slate-500 hover:bg-rose-50 hover:text-rose-600"
                        >
                          <MaterialIcon name="delete" className="text-[18px]" />
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
                      <div className="md:col-span-3">
                        <label className="block text-xs font-medium text-slate-600">
                          Start Date
                        </label>
                        <input
                          type="date"
                          value={rule.startDate ?? ""}
                          onChange={(e) =>
                            setPriceAdjustments((prev) =>
                              prev.map((r, i) =>
                                i === idx
                                  ? { ...r, startDate: e.target.value || null }
                                  : r,
                              ),
                            )
                          }
                          className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                        />
                      </div>
                      <div className="md:col-span-3">
                        <label className="block text-xs font-medium text-slate-600">
                          End Date
                        </label>
                        <input
                          type="date"
                          value={rule.endDate ?? ""}
                          onChange={(e) =>
                            setPriceAdjustments((prev) =>
                              prev.map((r, i) =>
                                i === idx
                                  ? { ...r, endDate: e.target.value || null }
                                  : r,
                              ),
                            )
                          }
                          className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                        />
                      </div>
                      <div className="md:col-span-6">
                        <span className="block text-xs font-medium text-slate-600">
                          Weekdays (empty = all)
                        </span>
                        <div className="mt-1 flex flex-wrap gap-1">
                          {WEEKDAY_OPTIONS.map((d) => (
                            <button
                              key={d.value}
                              type="button"
                              onClick={() =>
                                setPriceAdjustments((prev) =>
                                  prev.map((r, i) =>
                                    i === idx
                                      ? { ...r, weekdays: toggleInt(r.weekdays, d.value) }
                                      : r,
                                  ),
                                )
                              }
                              className={`rounded-md border px-2 py-1 text-xs font-medium ${
                                rule.weekdays.includes(d.value)
                                  ? "border-slate-900 bg-slate-900 text-white"
                                  : "border-slate-300 bg-white text-slate-700"
                              }`}
                            >
                              {d.short}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Single Active Tour Discount */}
          <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Tour Discount (One Active Discount)
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                  Applies to adults and children after peak/seasonal adjustments.
                  Never applies to extras.
                </p>
              </div>
              {discount ? (
                <button
                  type="button"
                  onClick={() => setDiscount(null)}
                  className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100"
                >
                  Remove Discount
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() =>
                    setDiscount({
                      name: "Early Bird Discount",
                      valueType: "percentage",
                      percentageBps: 1000,
                      fixedAmountMinor: null,
                      startDate: null,
                      endDate: null,
                      weekdays: [],
                      isActive: true,
                    })
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <MaterialIcon name="add" className="text-[16px]" />
                  <span>Add Tour Discount</span>
                </button>
              )}
            </div>

            {discount && (
              <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50/50 p-4">
                <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-600">
                      Discount Name
                    </label>
                    <input
                      type="text"
                      value={discount.name}
                      onChange={(e) =>
                        setDiscount({ ...discount, name: e.target.value })
                      }
                      className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600">
                      Type
                    </label>
                    <select
                      value={discount.valueType}
                      onChange={(e) => {
                        const next = e.target.value as
                          | "percentage"
                          | "fixed_amount";
                        setDiscount({
                          ...discount,
                          valueType: next,
                          percentageBps: next === "percentage" ? 1000 : null,
                          fixedAmountMinor: next === "fixed_amount" ? 0 : null,
                        });
                      }}
                      className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                    >
                      <option value="percentage">Percentage (%)</option>
                      <option value="fixed_amount">
                        Fixed ({effectiveCurrency})
                      </option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600">
                      {discount.valueType === "percentage"
                        ? "Discount (%)"
                        : `Discount (${effectiveCurrency})`}
                    </label>
                    {discount.valueType === "percentage" ? (
                      <input
                        type="number"
                        min={0}
                        max={100}
                        step="0.01"
                        value={bpsToPct(discount.percentageBps)}
                        onChange={(e) =>
                          setDiscount({
                            ...discount,
                            percentageBps: pctToBps(e.target.value),
                          })
                        }
                        className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                      />
                    ) : (
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        value={minorToMajor(discount.fixedAmountMinor)}
                        onChange={(e) =>
                          setDiscount({
                            ...discount,
                            fixedAmountMinor: majorToMinor(e.target.value),
                          })
                        }
                        className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                      />
                    )}
                  </div>
                  <div className="flex items-end pb-1">
                    <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700">
                      <input
                        type="checkbox"
                        checked={discount.isActive}
                        onChange={(e) =>
                          setDiscount({ ...discount, isActive: e.target.checked })
                        }
                        className="h-4 w-4 rounded border-slate-300"
                      />
                      <span>Active</span>
                    </label>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
                  <div className="md:col-span-3">
                    <label className="block text-xs font-medium text-slate-600">
                      Start Date (optional)
                    </label>
                    <input
                      type="date"
                      value={discount.startDate ?? ""}
                      onChange={(e) =>
                        setDiscount({
                          ...discount,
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
                      value={discount.endDate ?? ""}
                      onChange={(e) =>
                        setDiscount({
                          ...discount,
                          endDate: e.target.value || null,
                        })
                      }
                      className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                    />
                  </div>
                  <div className="md:col-span-6">
                    <span className="block text-xs font-medium text-slate-600">
                      Weekdays (empty = all)
                    </span>
                    <div className="mt-1 flex flex-wrap gap-1">
                      {WEEKDAY_OPTIONS.map((d) => (
                        <button
                          key={d.value}
                          type="button"
                          onClick={() =>
                            setDiscount({
                              ...discount,
                              weekdays: toggleInt(discount.weekdays, d.value),
                            })
                          }
                          className={`rounded-md border px-2 py-1 text-xs font-medium ${
                            discount.weekdays.includes(d.value)
                              ? "border-slate-900 bg-slate-900 text-white"
                              : "border-slate-300 bg-white text-slate-700"
                          }`}
                        >
                          {d.short}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </section>

          {/* Mandatory Refundable Policy & Cancellation Windows */}
          <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
            <h2 className="text-base font-semibold text-slate-900">
              Refundable Policy &amp; Cancellation Windows (Mandatory)
            </h2>
            <div className="flex flex-wrap gap-4 rounded-lg border border-slate-200 bg-slate-50 p-3.5">
              <label className="inline-flex items-center gap-2 text-sm font-medium text-slate-800">
                <input
                  type="radio"
                  name="tour-refundable"
                  checked={isRefundable}
                  onChange={() => setIsRefundable(true)}
                  className="h-4 w-4"
                />
                <span>Refundable</span>
              </label>
              <label className="inline-flex items-center gap-2 text-sm font-medium text-slate-800">
                <input
                  type="radio"
                  name="tour-refundable"
                  checked={!isRefundable}
                  onChange={() => setIsRefundable(false)}
                  className="h-4 w-4"
                />
                <span>Non-Refundable (100% penalty)</span>
              </label>
            </div>

            {isRefundable && (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap gap-4">
                    <label className="inline-flex items-center gap-2 text-sm text-slate-700">
                      <input
                        type="radio"
                        name="tour-cancel-source"
                        checked={useGlobalCancelPolicy}
                        onChange={() => setUseGlobalCancelPolicy(true)}
                        className="h-4 w-4"
                      />
                      <span>
                        Inherit Global Windows (
                        {initialState.globalCancellationWindows.length})
                      </span>
                    </label>
                    <label className="inline-flex items-center gap-2 text-sm text-slate-700">
                      <input
                        type="radio"
                        name="tour-cancel-source"
                        checked={!useGlobalCancelPolicy}
                        onChange={() => setUseGlobalCancelPolicy(false)}
                        className="h-4 w-4"
                      />
                      <span>Custom Tour Cancellation Windows</span>
                    </label>
                  </div>
                  {!useGlobalCancelPolicy && (
                    <button
                      type="button"
                      onClick={() =>
                        setCancelWindows((prev) => [
                          ...prev,
                          {
                            hoursBeforeStart: prev.length === 0 ? 24 : 48,
                            chargeType: "percentage",
                            chargePercentageBps: 5000,
                            chargeFixedMinor: null,
                            currencyCode: null,
                            description: "",
                            isActive: true,
                          },
                        ])
                      }
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <MaterialIcon name="add" className="text-[16px]" />
                      <span>Add Window</span>
                    </button>
                  )}
                </div>

                {!useGlobalCancelPolicy &&
                  cancelWindows.map((w, idx) => (
                    <div
                      key={`tw-${idx}`}
                      className="grid grid-cols-1 gap-3 rounded-lg border border-slate-200 bg-slate-50/50 p-3 md:grid-cols-12"
                    >
                      <div className="md:col-span-2">
                        <label className="block text-xs text-slate-600">
                          Hours Before
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={8760}
                          value={w.hoursBeforeStart}
                          onChange={(e) =>
                            setCancelWindows((prev) =>
                              prev.map((item, i) =>
                                i === idx
                                  ? {
                                      ...item,
                                      hoursBeforeStart: Number(e.target.value) || 0,
                                    }
                                  : item,
                              ),
                            )
                          }
                          className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                        />
                      </div>
                      <div className="md:col-span-2">
                        <label className="block text-xs text-slate-600">Type</label>
                        <select
                          value={w.chargeType}
                          onChange={(e) => {
                            const nextType = e.target.value as CancellationChargeType;
                            setCancelWindows((prev) =>
                              prev.map((item, i) =>
                                i === idx
                                  ? {
                                      ...item,
                                      chargeType: nextType,
                                      chargePercentageBps:
                                        nextType === "percentage" ? 5000 : null,
                                      chargeFixedMinor:
                                        nextType === "fixed_amount" ? 0 : null,
                                      currencyCode:
                                        nextType === "fixed_amount"
                                          ? effectiveCurrency
                                          : null,
                                    }
                                  : item,
                              ),
                            );
                          }}
                          className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                        >
                          <option value="percentage">Percentage (%)</option>
                          <option value="fixed_amount">
                            Fixed ({effectiveCurrency})
                          </option>
                        </select>
                      </div>
                      <div className="md:col-span-2">
                        <label className="block text-xs text-slate-600">Penalty</label>
                        {w.chargeType === "percentage" ? (
                          <input
                            type="number"
                            min={0}
                            max={100}
                            step="0.01"
                            value={bpsToPct(w.chargePercentageBps)}
                            onChange={(e) =>
                              setCancelWindows((prev) =>
                                prev.map((item, i) =>
                                  i === idx
                                    ? {
                                        ...item,
                                        chargePercentageBps: pctToBps(e.target.value),
                                      }
                                    : item,
                                ),
                              )
                            }
                            className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                          />
                        ) : (
                          <input
                            type="number"
                            min={0}
                            step="0.01"
                            value={minorToMajor(w.chargeFixedMinor)}
                            onChange={(e) =>
                              setCancelWindows((prev) =>
                                prev.map((item, i) =>
                                  i === idx
                                    ? {
                                        ...item,
                                        chargeFixedMinor: majorToMinor(e.target.value),
                                      }
                                    : item,
                                ),
                              )
                            }
                            className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                          />
                        )}
                      </div>
                      <div className="md:col-span-5">
                        <label className="block text-xs text-slate-600">
                          Description
                        </label>
                        <input
                          type="text"
                          value={w.description ?? ""}
                          onChange={(e) =>
                            setCancelWindows((prev) =>
                              prev.map((item, i) =>
                                i === idx
                                  ? { ...item, description: e.target.value }
                                  : item,
                              ),
                            )
                          }
                          className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                        />
                      </div>
                      <div className="flex items-end justify-end md:col-span-1">
                        <button
                          type="button"
                          onClick={() =>
                            setCancelWindows((prev) =>
                              prev.filter((_, i) => i !== idx),
                            )
                          }
                          aria-label={`Remove window ${idx + 1}`}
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

          <div className="flex justify-end">
            <button
              type="button"
              disabled={isPending || migrationPending}
              onClick={handleSavePricing}
              className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
            >
              <MaterialIcon name="save" className="text-[18px]" />
              <span>{isPending ? "Saving..." : "Save Tour Pricing"}</span>
            </button>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 2: TOUR EXTRAS (Booking Add-ons, Not in Tour Detail Editor)     */}
      {/* =================================================================== */}
      {activeTab === "extras" && (
        <div className="space-y-6">
          <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Tour-Specific Extras
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                  Available during booking (not shown in the Tour Detail Editor).
                  Fixed unit price multiplied by selected quantity; not discounted
                  and has no passenger or date restrictions.
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  setExtras((prev) => [
                    ...prev,
                    {
                      id: createId("extra"),
                      name: "Private Hotel Pickup",
                      description: "",
                      unitPriceMinor: 2500,
                      minQuantity: null,
                      maxQuantity: null,
                      isActive: true,
                    },
                  ])
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <MaterialIcon name="add" className="text-[16px]" />
                <span>Add Extra</span>
              </button>
            </div>

            {extras.length === 0 ? (
              <p className="rounded-lg border border-dashed border-slate-200 p-6 text-center text-xs text-slate-500">
                No extras configured for this tour yet.
              </p>
            ) : (
              <div className="space-y-3">
                {extras.map((ex, idx) => (
                  <div
                    key={ex.id}
                    className="grid grid-cols-1 gap-3 rounded-lg border border-slate-200 bg-slate-50/50 p-4 md:grid-cols-12"
                  >
                    <div className="md:col-span-3">
                      <label className="block text-xs font-medium text-slate-600">
                        Extra Name
                      </label>
                      <input
                        type="text"
                        value={ex.name}
                        onChange={(e) =>
                          setExtras((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, name: e.target.value } : item,
                            ),
                          )
                        }
                        className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                      />
                    </div>
                    <div className="md:col-span-3">
                      <label className="block text-xs font-medium text-slate-600">
                        Description
                      </label>
                      <input
                        type="text"
                        value={ex.description}
                        onChange={(e) =>
                          setExtras((prev) =>
                            prev.map((item, i) =>
                              i === idx
                                ? { ...item, description: e.target.value }
                                : item,
                            ),
                          )
                        }
                        className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                      />
                    </div>
                    <div className="md:col-span-2">
                      <label className="block text-xs font-medium text-slate-600">
                        Unit Price ({effectiveCurrency})
                      </label>
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        value={minorToMajor(ex.unitPriceMinor)}
                        onChange={(e) =>
                          setExtras((prev) =>
                            prev.map((item, i) =>
                              i === idx
                                ? {
                                    ...item,
                                    unitPriceMinor: majorToMinor(e.target.value),
                                  }
                                : item,
                            ),
                          )
                        }
                        className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                      />
                    </div>
                    <div className="md:col-span-1">
                      <label className="block text-xs font-medium text-slate-600">
                        Min Qty
                      </label>
                      <input
                        type="number"
                        min={0}
                        placeholder="—"
                        value={ex.minQuantity ?? ""}
                        onChange={(e) =>
                          setExtras((prev) =>
                            prev.map((item, i) =>
                              i === idx
                                ? {
                                    ...item,
                                    minQuantity:
                                      e.target.value === ""
                                        ? null
                                        : Number(e.target.value),
                                  }
                                : item,
                            ),
                          )
                        }
                        className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm"
                      />
                    </div>
                    <div className="md:col-span-1">
                      <label className="block text-xs font-medium text-slate-600">
                        Max Qty
                      </label>
                      <input
                        type="number"
                        min={1}
                        placeholder="—"
                        value={ex.maxQuantity ?? ""}
                        onChange={(e) =>
                          setExtras((prev) =>
                            prev.map((item, i) =>
                              i === idx
                                ? {
                                    ...item,
                                    maxQuantity:
                                      e.target.value === ""
                                        ? null
                                        : Number(e.target.value),
                                  }
                                : item,
                            ),
                          )
                        }
                        className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm"
                      />
                    </div>
                    <div className="flex items-end justify-between gap-2 md:col-span-2">
                      <label className="inline-flex items-center gap-1.5 text-xs text-slate-700">
                        <input
                          type="checkbox"
                          checked={ex.isActive}
                          onChange={(e) =>
                            setExtras((prev) =>
                              prev.map((item, i) =>
                                i === idx
                                  ? { ...item, isActive: e.target.checked }
                                  : item,
                              ),
                            )
                          }
                          className="h-4 w-4 rounded border-slate-300"
                        />
                        <span>Active</span>
                      </label>
                      <button
                        type="button"
                        onClick={() =>
                          setExtras((prev) => prev.filter((_, i) => i !== idx))
                        }
                        aria-label={`Remove extra ${ex.name}`}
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

          <div className="flex justify-end">
            <button
              type="button"
              disabled={isPending || migrationPending}
              onClick={handleSavePricing}
              className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
            >
              <MaterialIcon name="save" className="text-[18px]" />
              <span>{isPending ? "Saving..." : "Save Tour Extras"}</span>
            </button>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 3: TOUR AVAILABILITY                                            */}
      {/* =================================================================== */}
      {activeTab === "availability" && (
        <div className="space-y-6">
          <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Tour Availability Mode
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                  {useGlobalAvail
                    ? "This tour currently inherits Global Availability settings automatically. No daily passenger capacity restrictions apply."
                    : "This tour uses an independent Custom Availability configuration. Future global changes will not affect this tour."}
                </p>
              </div>
              {useGlobalAvail ? (
                <button
                  type="button"
                  disabled={isPending || migrationPending}
                  onClick={handleSwitchToCustomAvailability}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
                >
                  <MaterialIcon name="content_copy" className="text-[16px]" />
                  <span>Switch to Custom (Copy Global Settings)</span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={isPending || migrationPending}
                  onClick={handleRestoreGlobalAvailability}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-4 py-2 text-xs font-medium text-amber-900 hover:bg-amber-100 disabled:opacity-50"
                >
                  <MaterialIcon name="restore" className="text-[16px]" />
                  <span>Switch Back to Global Availability</span>
                </button>
              )}
            </div>

            {useGlobalAvail ? (
              <div className="grid grid-cols-1 gap-4 rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs text-slate-700 md:grid-cols-3">
                <div>
                  <span className="font-semibold text-slate-900">Timezone:</span>{" "}
                  {globalDefaults.timezone}
                </div>
                <div>
                  <span className="font-semibold text-slate-900">
                    Min Advance Hours:
                  </span>{" "}
                  {globalDefaults.cutoffHours}h
                </div>
                <div>
                  <span className="font-semibold text-slate-900">Baseline:</span>{" "}
                  {globalDefaults.availabilityDefaults.defaultOpenStatus}
                </div>
                <div>
                  <span className="font-semibold text-slate-900">Weekdays:</span>{" "}
                  {globalDefaults.availabilityDefaults.allWeekdays
                    ? "All Weekdays"
                    : globalDefaults.availabilityDefaults.allowedWeekdays.join(", ")}
                </div>
                <div>
                  <span className="font-semibold text-slate-900">Months:</span>{" "}
                  {globalDefaults.availabilityDefaults.allMonths
                    ? "All Months"
                    : globalDefaults.availabilityDefaults.allowedMonths.join(", ")}
                </div>
                <div>
                  <span className="font-semibold text-slate-900">
                    Active Rules:
                  </span>{" "}
                  {globalDefaults.availabilityDefaults.periodRules.length} periods,{" "}
                  {globalDefaults.availabilityDefaults.recurringRules.length}{" "}
                  recurring,{" "}
                  {globalDefaults.availabilityDefaults.closureRules.length} closures
                </div>
              </div>
            ) : (
              <div className="space-y-5 border-t border-slate-100 pt-4">
                <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700">
                      Advance Booking Minimum Hours
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={8760}
                      value={customCutoffHours}
                      onChange={(e) =>
                        setCustomCutoffHours(Number(e.target.value) || 0)
                      }
                      className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700">
                      Timezone (IANA)
                    </label>
                    <input
                      list="tour-iana-tz-list"
                      type="text"
                      value={customTimezone}
                      onChange={(e) => setCustomTimezone(e.target.value)}
                      className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                    <datalist id="tour-iana-tz-list">
                      {COMMON_TIMEZONES.map((tz) => (
                        <option key={tz} value={tz} />
                      ))}
                    </datalist>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700">
                      Baseline Status
                    </label>
                    <select
                      value={customAvailability.defaultOpenStatus}
                      onChange={(e) =>
                        setCustomAvailability((prev) => ({
                          ...prev,
                          defaultOpenStatus: e.target.value as
                            | "open"
                            | "closed",
                        }))
                      }
                      className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                    >
                      <option value="open">Open by default</option>
                      <option value="closed">Closed by default</option>
                    </select>
                  </div>
                </div>

                {/* Weekdays */}
                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-700">
                      Operating Weekdays
                    </span>
                    <label className="inline-flex items-center gap-1.5 text-xs text-slate-700">
                      <input
                        type="checkbox"
                        checked={customAvailability.allWeekdays}
                        onChange={(e) =>
                          setCustomAvailability((prev) => ({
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
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {WEEKDAY_OPTIONS.map((d) => {
                      const sel =
                        customAvailability.allWeekdays ||
                        customAvailability.allowedWeekdays.includes(d.value);
                      return (
                        <button
                          key={d.value}
                          type="button"
                          disabled={customAvailability.allWeekdays}
                          onClick={() =>
                            setCustomAvailability((prev) => ({
                              ...prev,
                              allowedWeekdays: toggleInt(
                                prev.allowedWeekdays,
                                d.value,
                              ),
                            }))
                          }
                          className={`rounded-lg border px-3 py-1 text-xs font-medium ${
                            sel
                              ? "border-slate-900 bg-slate-900 text-white"
                              : "border-slate-300 bg-white text-slate-700"
                          } disabled:opacity-60`}
                        >
                          {d.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Months */}
                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-700">
                      Operating Months
                    </span>
                    <label className="inline-flex items-center gap-1.5 text-xs text-slate-700">
                      <input
                        type="checkbox"
                        checked={customAvailability.allMonths}
                        onChange={(e) =>
                          setCustomAvailability((prev) => ({
                            ...prev,
                            allMonths: e.target.checked,
                            allowedMonths: e.target.checked
                              ? [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]
                              : prev.allowedMonths,
                          }))
                        }
                        className="h-4 w-4 rounded border-slate-300"
                      />
                      <span>All Months</span>
                    </label>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {MONTH_OPTIONS.map((m) => {
                      const sel =
                        customAvailability.allMonths ||
                        customAvailability.allowedMonths.includes(m.value);
                      return (
                        <button
                          key={m.value}
                          type="button"
                          disabled={customAvailability.allMonths}
                          onClick={() =>
                            setCustomAvailability((prev) => ({
                              ...prev,
                              allowedMonths: toggleInt(
                                prev.allowedMonths,
                                m.value,
                              ),
                            }))
                          }
                          className={`rounded-lg border px-2.5 py-1 text-xs font-medium ${
                            sel
                              ? "border-slate-900 bg-slate-900 text-white"
                              : "border-slate-300 bg-white text-slate-700"
                          } disabled:opacity-60`}
                        >
                          {m.short}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Period Rules */}
                <div className="space-y-2 border-t border-slate-100 pt-4">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-700">
                      Open &amp; Closed Date-Range Periods
                    </span>
                    <div className="flex gap-2">
                      {(["open", "closed"] as GlobalAvailabilityPeriodStatus[]).map(
                        (st) => (
                          <button
                            key={st}
                            type="button"
                            onClick={() => {
                              const today = new Date().toISOString().slice(0, 10);
                              const nextRule: GlobalAvailabilityPeriodRule = {
                                id: createId("tp"),
                                label:
                                  st === "open" ? "Open Period" : "Closed Period",
                                status: st,
                                startDate: today,
                                endDate: today,
                                isActive: true,
                              };
                              setCustomAvailability((prev) => ({
                                ...prev,
                                periodRules: [...prev.periodRules, nextRule],
                              }));
                            }}
                            className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            + Add {st === "open" ? "Open" : "Closed"} Period
                          </button>
                        ),
                      )}
                    </div>
                  </div>
                  {customAvailability.periodRules.map((p, idx) => (
                    <div
                      key={p.id}
                      className="grid grid-cols-1 gap-2 rounded-lg border border-slate-200 bg-slate-50/50 p-3 md:grid-cols-12"
                    >
                      <input
                        type="text"
                        value={p.label}
                        onChange={(e) =>
                          setCustomAvailability((prev) => ({
                            ...prev,
                            periodRules: prev.periodRules.map((item, i) =>
                              i === idx ? { ...item, label: e.target.value } : item,
                            ),
                          }))
                        }
                        className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm md:col-span-4"
                      />
                      <select
                        value={p.status}
                        onChange={(e) =>
                          setCustomAvailability((prev) => ({
                            ...prev,
                            periodRules: prev.periodRules.map((item, i) =>
                              i === idx
                                ? {
                                    ...item,
                                    status: e.target.value as "open" | "closed",
                                  }
                                : item,
                            ),
                          }))
                        }
                        className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm md:col-span-2"
                      >
                        <option value="open">Open</option>
                        <option value="closed">Closed</option>
                      </select>
                      <input
                        type="date"
                        value={p.startDate}
                        onChange={(e) =>
                          setCustomAvailability((prev) => ({
                            ...prev,
                            periodRules: prev.periodRules.map((item, i) =>
                              i === idx
                                ? { ...item, startDate: e.target.value }
                                : item,
                            ),
                          }))
                        }
                        className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm md:col-span-2"
                      />
                      <input
                        type="date"
                        value={p.endDate}
                        onChange={(e) =>
                          setCustomAvailability((prev) => ({
                            ...prev,
                            periodRules: prev.periodRules.map((item, i) =>
                              i === idx
                                ? { ...item, endDate: e.target.value }
                                : item,
                            ),
                          }))
                        }
                        className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm md:col-span-2"
                      />
                      <div className="flex items-center justify-end md:col-span-2">
                        <button
                          type="button"
                          onClick={() =>
                            setCustomAvailability((prev) => ({
                              ...prev,
                              periodRules: prev.periodRules.filter(
                                (_, i) => i !== idx,
                              ),
                            }))
                          }
                          aria-label={`Remove period ${p.label}`}
                          className="rounded-lg p-1.5 text-slate-500 hover:bg-rose-50 hover:text-rose-600"
                        >
                          <MaterialIcon name="delete" className="text-[18px]" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Recurring Rules */}
                <div className="space-y-2 border-t border-slate-100 pt-4">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-700">
                      Recurring Rules
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const nextRec: GlobalRecurringAvailabilityRule = {
                          id: createId("trec"),
                          label: "Recurring Rule",
                          status: "closed",
                          allWeekdays: false,
                          weekdays: [7],
                          allMonths: true,
                          months: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
                          startDate: null,
                          endDate: null,
                          isActive: true,
                        };
                        setCustomAvailability((prev) => ({
                          ...prev,
                          recurringRules: [...prev.recurringRules, nextRec],
                        }));
                      }}
                      className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      + Add Recurring Rule
                    </button>
                  </div>
                  {customAvailability.recurringRules.map((r, idx) => (
                    <div
                      key={r.id}
                      className="space-y-2 rounded-lg border border-slate-200 bg-slate-50/50 p-3"
                    >
                      <div className="grid grid-cols-1 gap-2 md:grid-cols-12">
                        <input
                          type="text"
                          value={r.label}
                          onChange={(e) =>
                            setCustomAvailability((prev) => ({
                              ...prev,
                              recurringRules: prev.recurringRules.map((item, i) =>
                                i === idx ? { ...item, label: e.target.value } : item,
                              ),
                            }))
                          }
                          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm md:col-span-5"
                        />
                        <select
                          value={r.status}
                          onChange={(e) =>
                            setCustomAvailability((prev) => ({
                              ...prev,
                              recurringRules: prev.recurringRules.map((item, i) =>
                                i === idx
                                  ? {
                                      ...item,
                                      status: e.target.value as "open" | "closed",
                                    }
                                  : item,
                              ),
                            }))
                          }
                          className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm md:col-span-3"
                        >
                          <option value="open">Open</option>
                          <option value="closed">Closed</option>
                        </select>
                        <div className="flex items-center justify-end md:col-span-4">
                          <button
                            type="button"
                            onClick={() =>
                              setCustomAvailability((prev) => ({
                                ...prev,
                                recurringRules: prev.recurringRules.filter(
                                  (_, i) => i !== idx,
                                ),
                              }))
                            }
                            aria-label={`Remove recurring rule ${r.label}`}
                            className="rounded-lg p-1.5 text-slate-500 hover:bg-rose-50 hover:text-rose-600"
                          >
                            <MaterialIcon name="delete" className="text-[18px]" />
                          </button>
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {WEEKDAY_OPTIONS.map((d) => (
                          <button
                            key={d.value}
                            type="button"
                            onClick={() =>
                              setCustomAvailability((prev) => ({
                                ...prev,
                                recurringRules: prev.recurringRules.map((item, i) =>
                                  i === idx
                                    ? {
                                        ...item,
                                        allWeekdays: false,
                                        weekdays: toggleInt(item.weekdays, d.value),
                                      }
                                    : item,
                                ),
                              }))
                            }
                            className={`rounded-md border px-2 py-0.5 text-xs ${
                              r.weekdays.includes(d.value)
                                ? "border-slate-900 bg-slate-900 text-white"
                                : "border-slate-300 bg-white text-slate-700"
                            }`}
                          >
                            {d.short}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Closure Rules */}
                <div className="space-y-2 border-t border-slate-100 pt-4">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-700">
                      Date-Range Closure Rules
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const today = new Date().toISOString().slice(0, 10);
                        const nextClosure: GlobalDateRangeClosureRule = {
                          id: createId("tclose"),
                          label: "Tour Closure",
                          startDate: today,
                          endDate: today,
                          reason: "",
                          isActive: true,
                        };
                        setCustomAvailability((prev) => ({
                          ...prev,
                          closureRules: [...prev.closureRules, nextClosure],
                        }));
                      }}
                      className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      + Add Closure
                    </button>
                  </div>
                  {customAvailability.closureRules.map((c, idx) => (
                    <div
                      key={c.id}
                      className="grid grid-cols-1 gap-2 rounded-lg border border-slate-200 bg-slate-50/50 p-3 md:grid-cols-12"
                    >
                      <input
                        type="text"
                        value={c.label}
                        onChange={(e) =>
                          setCustomAvailability((prev) => ({
                            ...prev,
                            closureRules: prev.closureRules.map((item, i) =>
                              i === idx ? { ...item, label: e.target.value } : item,
                            ),
                          }))
                        }
                        className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm md:col-span-3"
                      />
                      <input
                        type="date"
                        value={c.startDate}
                        onChange={(e) =>
                          setCustomAvailability((prev) => ({
                            ...prev,
                            closureRules: prev.closureRules.map((item, i) =>
                              i === idx
                                ? { ...item, startDate: e.target.value }
                                : item,
                            ),
                          }))
                        }
                        className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm md:col-span-2"
                      />
                      <input
                        type="date"
                        value={c.endDate}
                        onChange={(e) =>
                          setCustomAvailability((prev) => ({
                            ...prev,
                            closureRules: prev.closureRules.map((item, i) =>
                              i === idx
                                ? { ...item, endDate: e.target.value }
                                : item,
                            ),
                          }))
                        }
                        className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm md:col-span-2"
                      />
                      <input
                        type="text"
                        placeholder="Reason"
                        value={c.reason}
                        onChange={(e) =>
                          setCustomAvailability((prev) => ({
                            ...prev,
                            closureRules: prev.closureRules.map((item, i) =>
                              i === idx ? { ...item, reason: e.target.value } : item,
                            ),
                          }))
                        }
                        className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm md:col-span-4"
                      />
                      <div className="flex items-center justify-end md:col-span-1">
                        <button
                          type="button"
                          onClick={() =>
                            setCustomAvailability((prev) => ({
                              ...prev,
                              closureRules: prev.closureRules.filter(
                                (_, i) => i !== idx,
                              ),
                            }))
                          }
                          aria-label={`Remove closure ${c.label}`}
                          className="rounded-lg p-1.5 text-slate-500 hover:bg-rose-50 hover:text-rose-600"
                        >
                          <MaterialIcon name="delete" className="text-[18px]" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="flex justify-end pt-2">
                  <button
                    type="button"
                    disabled={isPending || migrationPending}
                    onClick={handleSaveCustomAvailability}
                    className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
                  >
                    <MaterialIcon name="save" className="text-[18px]" />
                    <span>
                      {isPending ? "Saving..." : "Save Custom Tour Availability"}
                    </span>
                  </button>
                </div>
              </div>
            )}
          </section>
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 4: AUDIT HISTORY                                                */}
      {/* =================================================================== */}
      {activeTab === "audit" && (
        <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
          <h2 className="text-base font-semibold text-slate-900">
            Tour Pricing &amp; Availability Audit History
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Records actor, timestamp, and before/after snapshots for every pricing,
            level, cancellation, and availability change.
          </p>

          {auditLogs.length === 0 ? (
            <p className="mt-4 rounded-lg border border-dashed border-slate-200 p-6 text-center text-xs text-slate-500">
              No changes recorded for this tour yet.
            </p>
          ) : (
            <div className="mt-4 divide-y divide-slate-200">
              {auditLogs.map((entry) => {
                const expanded = expandedAuditId === entry.id;
                return (
                  <div key={entry.id} className="py-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-xs font-medium text-slate-800">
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
                            setExpandedAuditId(expanded ? null : entry.id)
                          }
                          className="text-xs font-medium text-slate-700 underline"
                        >
                          {expanded ? "Hide Diff" : "View Before / After"}
                        </button>
                      </div>
                    </div>
                    {expanded && (
                      <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
                        <div>
                          <p className="mb-1 text-xs font-semibold text-slate-600">
                            Before
                          </p>
                          <pre className="max-h-60 overflow-auto rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-[11px] text-slate-700">
                            {JSON.stringify(entry.before, null, 2)}
                          </pre>
                        </div>
                        <div>
                          <p className="mb-1 text-xs font-semibold text-slate-600">
                            After
                          </p>
                          <pre className="max-h-60 overflow-auto rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-[11px] text-slate-700">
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
