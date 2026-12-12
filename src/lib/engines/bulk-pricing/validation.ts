import type {
  BulkPriceConflictItem,
  BulkPriceDraftItemInput,
  BulkPriceSubmissionItemRecord,
} from "@/types/bulk-pricing";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidUuid(value: string): boolean {
  return UUID_RE.test(value.trim());
}

/**
 * Filters a set of draft item inputs to ONLY changed rows (where proposed Adult
 * or Child price differs from the captured live baseline, or adds a new level).
 */
export function extractChangedBulkItems(
  items: readonly BulkPriceDraftItemInput[],
): BulkPriceDraftItemInput[] {
  return items.filter(
    (item) =>
      item.originalAdultPriceMinor !== item.proposedAdultPriceMinor ||
      item.originalChildPriceMinor !== item.proposedChildPriceMinor,
  );
}

/**
 * Validates draft metadata and changed price items before saving.
 */
export function validateBulkPriceDraftInput(input: {
  title: string;
  notes: string;
  items: readonly BulkPriceDraftItemInput[];
}): { ok: true; changedItems: BulkPriceDraftItemInput[] } | { ok: false; error: string } {
  const title = input.title.trim();
  if (title.length > 160) {
    return { ok: false, error: "Draft title must be 160 characters or fewer." };
  }
  if (input.notes.trim().length > 1000) {
    return { ok: false, error: "Notes must be 1,000 characters or fewer." };
  }

  const changedItems = extractChangedBulkItems(input.items);
  if (changedItems.length === 0) {
    return {
      ok: false,
      error: "No price changes detected. Edit at least one Adult or Child price before saving.",
    };
  }

  const seenKeys = new Set<string>();
  for (const item of changedItems) {
    if (
      !isValidUuid(item.serviceId) ||
      !isValidUuid(item.pricingConfigId) ||
      !isValidUuid(item.pricingRuleId)
    ) {
      return { ok: false, error: "One or more pricing item references are invalid." };
    }
    if (
      !Number.isInteger(item.paxIndex) ||
      item.paxIndex < 1 ||
      item.paxIndex > 500
    ) {
      return {
        ok: false,
        error: `Invalid pricing level (${item.paxIndex}). Levels must be between 1 and 500.`,
      };
    }
    if (
      !Number.isInteger(item.proposedAdultPriceMinor) ||
      item.proposedAdultPriceMinor < 0 ||
      !Number.isInteger(item.proposedChildPriceMinor) ||
      item.proposedChildPriceMinor < 0
    ) {
      return {
        ok: false,
        error: `Proposed prices for ${item.serviceTitleSnapshot} (Level ${item.paxIndex}) must be non-negative.`,
      };
    }
    const dedupKey = `${item.pricingRuleId}:${item.paxIndex}`;
    if (seenKeys.has(dedupKey)) {
      return {
        ok: false,
        error: `Duplicate price level detected for ${item.serviceTitleSnapshot} (Level ${item.paxIndex}).`,
      };
    }
    seenKeys.add(dedupKey);
  }

  return { ok: true, changedItems };
}

export function validateRejectionReason(
  reason: string,
): { ok: true; value: string } | { ok: false; error: string } {
  const trimmed = reason.trim();
  if (trimmed.length < 3) {
    return { ok: false, error: "Please provide a rejection reason (at least 3 characters)." };
  }
  if (trimmed.length > 600) {
    return { ok: false, error: "Rejection reason must be 600 characters or fewer." };
  }
  return { ok: true, value: trimmed };
}

/**
 * Pure conflict detection mirror of `admin_approve_bulk_price_submission`.
 * Compares live pricing levels against the original baseline captured when the draft
 * was prepared. Returns every conflicting service + pricing level without mutating.
 */
export function detectBulkPriceConflicts(
  submissionItems: readonly Pick<
    BulkPriceSubmissionItemRecord,
    | "serviceId"
    | "serviceTitleSnapshot"
    | "pricingRuleId"
    | "paxIndex"
    | "originalAdultPriceMinor"
    | "originalChildPriceMinor"
  >[],
  liveLevelsByRuleAndPax: ReadonlyMap<
    string,
    { adultPriceMinor: number; childPriceMinor: number }
  >,
): BulkPriceConflictItem[] {
  const conflicts: BulkPriceConflictItem[] = [];

  for (const item of submissionItems) {
    const key = `${item.pricingRuleId}:${item.paxIndex}`;
    const live = liveLevelsByRuleAndPax.get(key) ?? null;

    const baselineExisted = item.originalAdultPriceMinor !== null;
    const liveExists = live !== null;

    const changed =
      (!baselineExisted && liveExists) ||
      (baselineExisted && !liveExists) ||
      (liveExists &&
        (live.adultPriceMinor !== item.originalAdultPriceMinor ||
          live.childPriceMinor !== item.originalChildPriceMinor));

    if (changed) {
      conflicts.push({
        serviceId: item.serviceId,
        serviceTitle: item.serviceTitleSnapshot,
        pricingRuleId: item.pricingRuleId,
        paxIndex: item.paxIndex,
        expectedAdultPriceMinor: item.originalAdultPriceMinor,
        liveAdultPriceMinor: live ? live.adultPriceMinor : null,
        expectedChildPriceMinor: item.originalChildPriceMinor,
        liveChildPriceMinor: live ? live.childPriceMinor : null,
      });
    }
  }

  return conflicts;
}
