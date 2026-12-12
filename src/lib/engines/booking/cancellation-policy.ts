import type {
  BookingPolicySnapshotPayload,
  CancellationDeadlineEntry,
  CancellationEvaluationResult,
  CancellationPolicyWindow,
  ResolvedCancellationPolicy,
  ServicePricingConfig,
} from "@/types/booking-engine";

/**
 * Resolves the effective cancellation policy for a service.
 *
 * Rules:
 * - For tours, `config.isRefundable` is mandatory (true or false).
 * - If non-refundable (`isRefundable === false`), no refund windows apply (100% charge).
 * - If refundable:
 *   - Uses `serviceWindows` when `!config.useGlobalCancellationPolicy` (individual tour override).
 *   - Otherwise inherits `globalWindows` (global/category defaults).
 */
export function resolveEffectiveCancellationPolicy(input: {
  config: Pick<
    ServicePricingConfig,
    "serviceType" | "isRefundable" | "useGlobalCancellationPolicy" | "cancellationPolicyId"
  >;
  globalIsRefundable: boolean;
  globalWindows: readonly CancellationPolicyWindow[];
  serviceWindows: readonly CancellationPolicyWindow[];
  policyMeta?: {
    slug: string | null;
    name: string;
    summary: string;
  } | null;
}): { ok: true; policy: ResolvedCancellationPolicy } | { ok: false; error: string } {
  const { config, globalIsRefundable, globalWindows, serviceWindows, policyMeta } = input;

  if (config.serviceType === "tour" && config.isRefundable === null) {
    return {
      ok: false,
      error: "Refundable or non-refundable selection is mandatory for tours.",
    };
  }

  const isRefundable = config.isRefundable ?? globalIsRefundable;
  const useServiceOverride = !config.useGlobalCancellationPolicy;
  const policySource = useServiceOverride ? "service_override" : "global_default";

  const activeWindows = isRefundable
    ? (useServiceOverride ? serviceWindows : globalWindows)
        .filter((w) => w.isActive)
        .slice()
        .sort((a, b) => a.hoursBeforeStart - b.hoursBeforeStart || a.sortOrder - b.sortOrder)
    : [];

  return {
    ok: true,
    policy: {
      isRefundable,
      policySource,
      cancellationPolicyId: config.cancellationPolicyId,
      policySlug: policyMeta?.slug ?? null,
      policyName:
        policyMeta?.name ??
        (isRefundable ? "Refundable Cancellation Policy" : "Non-Refundable"),
      summary:
        policyMeta?.summary ??
        (isRefundable
          ? "Time-based cancellation windows apply relative to scheduled start time."
          : "Non-refundable booking. 100% cancellation charge applies."),
      windows: activeWindows,
    },
  };
}

/**
 * Computes exact UTC ISO deadline timestamps from a scheduled tour start time.
 */
export function calculateCancellationDeadlines(
  scheduledStartAt: string | Date,
  windows: readonly CancellationPolicyWindow[],
): CancellationDeadlineEntry[] {
  const startMs =
    scheduledStartAt instanceof Date
      ? scheduledStartAt.getTime()
      : Date.parse(scheduledStartAt);

  if (!Number.isFinite(startMs)) {
    return [];
  }

  return windows
    .filter((w) => w.isActive)
    .slice()
    .sort((a, b) => b.hoursBeforeStart - a.hoursBeforeStart || a.sortOrder - b.sortOrder)
    .map((w) => ({
      windowId: w.id,
      hoursBeforeStart: w.hoursBeforeStart,
      deadlineAt: new Date(startMs - w.hoursBeforeStart * 3_600_000).toISOString(),
      chargeType: w.chargeType,
      chargePercentageBps: w.chargePercentageBps,
      chargeFixedMinor: w.chargeFixedMinor,
      currencyCode: w.currencyCode,
      description: w.description,
    }));
}

function computeWindowChargeMinor(
  window: CancellationDeadlineEntry,
  bookingTotalMinor: number,
): number {
  const safeTotal = Math.max(0, Math.trunc(bookingTotalMinor));
  if (window.chargeType === "fixed_amount") {
    const fixed = Math.max(0, Math.trunc(window.chargeFixedMinor ?? 0));
    return Math.min(safeTotal, fixed);
  }
  const bps = Math.max(0, Math.min(10000, Math.trunc(window.chargePercentageBps ?? 0)));
  // Half-up rounding in minor units
  const charge = Math.floor((safeTotal * bps + 5000) / 10000);
  return Math.min(safeTotal, charge);
}

/**
 * Evaluates the exact cancellation charge & refund amount at `cancelledAt`
 * relative to `scheduledStartAt`.
 *
 * Window matching semantics:
 * - Windows specify `hoursBeforeStart` thresholds (e.g., 24h -> 100%, 72h -> 50%).
 * - If `cancelledAt` is less than `hoursBeforeStart` hours before `scheduledStartAt`,
 *   the tightest matching window (smallest `hoursBeforeStart` where `hoursRemaining < hoursBeforeStart`) applies.
 * - If `hoursRemaining >= max(hoursBeforeStart)` across all windows, cancellation is free (`chargeMinor = 0`).
 * - If `policy.isRefundable === false`, 100% charge applies at any time.
 */
export function evaluateCancellationCharge(input: {
  policy: Pick<ResolvedCancellationPolicy, "isRefundable" | "windows">;
  scheduledStartAt: string | Date;
  cancelledAt: string | Date;
  bookingTotalMinor: number;
}): CancellationEvaluationResult {
  const startDate =
    input.scheduledStartAt instanceof Date
      ? input.scheduledStartAt
      : new Date(input.scheduledStartAt);
  const cancelDate =
    input.cancelledAt instanceof Date
      ? input.cancelledAt
      : new Date(input.cancelledAt);

  const safeTotal = Math.max(0, Math.trunc(input.bookingTotalMinor));
  const hoursRemaining = (startDate.getTime() - cancelDate.getTime()) / 3_600_000;
  const deadlines = calculateCancellationDeadlines(startDate, input.policy.windows);

  if (!input.policy.isRefundable) {
    return {
      isRefundable: false,
      scheduledStartAt: startDate.toISOString(),
      cancelledAt: cancelDate.toISOString(),
      hoursRemaining,
      chargeMinor: safeTotal,
      refundMinor: 0,
      appliedWindow: null,
      deadlines: [],
    };
  }

  // Sort ascending by hoursBeforeStart so the tightest violated window wins
  const ascending = deadlines
    .slice()
    .sort((a, b) => a.hoursBeforeStart - b.hoursBeforeStart);

  const matched = ascending.find((w) => hoursRemaining < w.hoursBeforeStart) ?? null;

  if (!matched) {
    return {
      isRefundable: true,
      scheduledStartAt: startDate.toISOString(),
      cancelledAt: cancelDate.toISOString(),
      hoursRemaining,
      chargeMinor: 0,
      refundMinor: safeTotal,
      appliedWindow: null,
      deadlines,
    };
  }

  const chargeMinor = computeWindowChargeMinor(matched, safeTotal);
  return {
    isRefundable: true,
    scheduledStartAt: startDate.toISOString(),
    cancelledAt: cancelDate.toISOString(),
    hoursRemaining,
    chargeMinor,
    refundMinor: Math.max(0, safeTotal - chargeMinor),
    appliedWindow: matched,
    deadlines,
  };
}

/**
 * Builds an immutable, self-contained cancellation policy snapshot for `public.booking_snapshots`
 * with all time-based windows and pre-computed deadlines locked to `scheduledStartAt`.
 */
export function buildImmutableCancellationPolicySnapshot(input: {
  policy: ResolvedCancellationPolicy;
  scheduledStartAt: string | Date | null;
  capturedAt?: string;
}): BookingPolicySnapshotPayload {
  const scheduledIso =
    input.scheduledStartAt === null
      ? null
      : input.scheduledStartAt instanceof Date
        ? input.scheduledStartAt.toISOString()
        : new Date(input.scheduledStartAt).toISOString();

  const deadlines =
    input.policy.isRefundable && scheduledIso
      ? calculateCancellationDeadlines(scheduledIso, input.policy.windows)
      : [];

  const maxWindowHours =
    input.policy.isRefundable && input.policy.windows.length > 0
      ? Math.max(...input.policy.windows.map((w) => w.hoursBeforeStart))
      : null;

  return {
    schemaVersion: 1,
    cancellationPolicyId: input.policy.cancellationPolicyId,
    policySlug: input.policy.policySlug,
    policyName: input.policy.policyName,
    policySource: input.policy.policySource,
    freeCancelHours: maxWindowHours,
    isRefundable: input.policy.isRefundable,
    scheduledStartAt: scheduledIso,
    windows: deadlines,
    summary: input.policy.summary,
    capturedAt: input.capturedAt ?? new Date().toISOString(),
  };
}
