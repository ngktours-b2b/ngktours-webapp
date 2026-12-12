import { validateTourCanPublish } from "@/lib/cms/tours-content-validation";
import { parseTourPricingOverrideSettings } from "@/lib/engines/tour-settings-validation";
import type { TourPublicationStatus } from "@/types/cms-tours";

export type RawTourDashboardRow = {
  id: string;
  title: string;
  slug: string;
  status: TourPublicationStatus;
  shortDescription: string;
  destinationId: string | null;
  categoryId: string | null;
  tourTypeId: string | null;
  publishedAt: string | null;
  updatedAt: string;
};

export type RawVariantMemberRow = {
  groupId: string;
  tourId: string;
  isPrimary: boolean;
  sortOrder: number;
};

export type RawPricingConfigRow = {
  id: string;
  tourId: string;
  useGlobalDefaults: boolean;
  tourPricingLevelCount: number | null;
  overrideSettings?: Record<string, unknown> | null;
};

export type RawPricingRuleRow = {
  id: string;
  pricingConfigId: string;
  priority: number;
  pricingModel?: string;
  adultPriceMinor?: number | null;
  childPriceMinor?: number | null;
  infantPriceMinor?: number | null;
  groupPriceMinor?: number | null;
  metadata?: Record<string, unknown> | null;
};

export type RawPricingLevelRow = {
  pricingRuleId: string;
  paxIndex: number;
  adultPriceMinor: number | null;
  childPriceMinor?: number | null;
  infantPriceMinor?: number | null;
};

export type RawAvailabilityConfigRow = {
  id: string;
  tourId: string;
};

export type TourPricingReadinessState =
  | "complete"
  | "incomplete"
  | "unconfigured";

export type TourCatalogueSummary = {
  /** Catalogue product counts (each variant group of 2+ tours counts as 1 product). */
  totalProducts: number;
  publishedProducts: number;
  draftProducts: number;
  archivedProducts: number;
  /** Underlying individual tour record counts for operational transparency. */
  totalRecords: number;
  publishedRecords: number;
  draftRecords: number;
  archivedRecords: number;
  variantGroupCount: number;
};

export type TourPricingAvailabilitySummary = {
  /** Number of non-archived tour records evaluated (published + draft). */
  evaluatedTours: number;
  pricingComplete: number;
  pricingIncomplete: number;
  pricingUnconfigured: number;
  availabilityConfigured: number;
  requiringPricingAttention: number;
  publishedRequiringPricingAttention: number;
  defaultTourPricingLevels: number;
};

export type TourAttentionSeverity = "high" | "medium" | "info";

export type TourAttentionItem = {
  id: string;
  tourId: string;
  title: string;
  status: TourPublicationStatus;
  isVariantMember: boolean;
  severity: TourAttentionSeverity;
  issueType:
    | "published_no_pricing"
    | "published_incomplete_pricing"
    | "missing_assignment"
    | "incomplete_content"
    | "draft_unpublished";
  issueLabel: string;
  detail: string;
  actionKind: "edit_tour" | "fix_pricing";
  actionHref: string;
};

export type RecentTourRow = {
  id: string;
  title: string;
  slug: string;
  destinationName: string;
  status: TourPublicationStatus;
  updatedAt: string;
  isVariantMember: boolean;
};

export type CatalogueBreakdownBucket = {
  id: string;
  name: string;
  count: number;
  publishedCount: number;
  draftCount: number;
};

export type ToursManagerDashboardPermissions = {
  canManageTours: boolean;
  canManageTourPricing: boolean;
  canViewBulkPriceEditor: boolean;
  canViewPricingEngine: boolean;
  canManageDestinations: boolean;
  canManageEngineDefaults: boolean;
};

export type ToursManagerDashboardData = {
  migrationPending: boolean;
  pricingMigrationPending: boolean;
  loadError: string | null;
  permissions: ToursManagerDashboardPermissions;
  catalogue: TourCatalogueSummary;
  pricingAvailability: TourPricingAvailabilitySummary | null;
  attentionItems: TourAttentionItem[];
  totalAttentionCount: number;
  recentTours: RecentTourRow[];
  byDestination: CatalogueBreakdownBucket[];
  byCategory: CatalogueBreakdownBucket[];
};

export type ComputeToursManagerDashboardInput = {
  tours: readonly RawTourDashboardRow[];
  variantMembers: readonly RawVariantMemberRow[];
  destinationNameById: ReadonlyMap<string, string>;
  categoryNameById: ReadonlyMap<string, string>;
  defaultTourPricingLevels: number;
  includePricing: boolean;
  pricingConfigs: readonly RawPricingConfigRow[];
  pricingRules: readonly RawPricingRuleRow[];
  pricingLevels: readonly RawPricingLevelRow[];
  availabilityConfigs: readonly RawAvailabilityConfigRow[];
};

const SEVERITY_RANK: Record<TourAttentionSeverity, number> = {
  high: 0,
  medium: 1,
  info: 2,
};

const MAX_ATTENTION_ITEMS = 12;
const MAX_RECENT_TOURS = 8;
const MAX_BREAKDOWN_BUCKETS = 8;

type CatalogueEntry = {
  representative: RawTourDashboardRow;
  status: TourPublicationStatus;
  isVariantGroup: boolean;
};

/**
 * Groups tours according to NGK's variant-group catalogue rules:
 * - A variant group with 2+ present tour records counts as ONE catalogue product.
 * - Status of a grouped product: published if any member is published, else draft
 *   if any member is draft, else archived.
 * - Representative tour for breakdown attribution: primary member (or first ordered).
 * - Standalone tours count as 1 catalogue product each.
 */
function buildCatalogueEntries(
  tours: readonly RawTourDashboardRow[],
  variantMembers: readonly RawVariantMemberRow[],
): {
  entries: CatalogueEntry[];
  variantGroupTourIds: Set<string>;
  variantGroupCount: number;
} {
  const tourById = new Map(tours.map((t) => [t.id, t]));
  const membersByGroup = new Map<string, RawVariantMemberRow[]>();

  for (const m of variantMembers) {
    if (!tourById.has(m.tourId)) continue;
    const list = membersByGroup.get(m.groupId) ?? [];
    list.push(m);
    membersByGroup.set(m.groupId, list);
  }

  const entries: CatalogueEntry[] = [];
  const variantGroupTourIds = new Set<string>();
  let variantGroupCount = 0;

  for (const [, members] of membersByGroup.entries()) {
    if (members.length < 2) continue;
    variantGroupCount += 1;

    const ordered = [...members].sort((a, b) => a.sortOrder - b.sortOrder);
    for (const m of ordered) {
      variantGroupTourIds.add(m.tourId);
    }

    const memberTours = ordered
      .map((m) => tourById.get(m.tourId))
      .filter((t): t is RawTourDashboardRow => Boolean(t));

    if (memberTours.length === 0) continue;

    const primaryMember = ordered.find((m) => m.isPrimary);
    const representative =
      (primaryMember ? tourById.get(primaryMember.tourId) : undefined) ??
      memberTours[0];

    const status: TourPublicationStatus = memberTours.some(
      (t) => t.status === "published",
    )
      ? "published"
      : memberTours.some((t) => t.status === "draft")
        ? "draft"
        : "archived";

    entries.push({
      representative,
      status,
      isVariantGroup: true,
    });
  }

  for (const tour of tours) {
    if (variantGroupTourIds.has(tour.id)) continue;
    entries.push({
      representative: tour,
      status: tour.status,
      isVariantGroup: false,
    });
  }

  return { entries, variantGroupTourIds, variantGroupCount };
}

function buildBreakdownBuckets(
  entries: readonly CatalogueEntry[],
  getKeyAndName: (tour: RawTourDashboardRow) => { id: string; name: string },
): CatalogueBreakdownBucket[] {
  const map = new Map<string, CatalogueBreakdownBucket>();

  for (const entry of entries) {
    // Exclude archived products from active catalogue distribution breakdown
    if (entry.status === "archived") continue;
    const { id, name } = getKeyAndName(entry.representative);
    const existing = map.get(id);
    if (existing) {
      existing.count += 1;
      if (entry.status === "published") existing.publishedCount += 1;
      if (entry.status === "draft") existing.draftCount += 1;
    } else {
      map.set(id, {
        id,
        name,
        count: 1,
        publishedCount: entry.status === "published" ? 1 : 0,
        draftCount: entry.status === "draft" ? 1 : 0,
      });
    }
  }

  return [...map.values()]
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
    .slice(0, MAX_BREAKDOWN_BUCKETS);
}

const MAX_VALID_PRICE_MINOR = 100_000_000;

function isValidPositiveMinorPrice(value: number | null | undefined): boolean {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value > 0 &&
    value <= MAX_VALID_PRICE_MINOR
  );
}

function isValidNonNegativeMinorPrice(value: number | null | undefined): boolean {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= 0 &&
    value <= MAX_VALID_PRICE_MINOR
  );
}

function hasValidTierBracket(metadata: Record<string, unknown> | null | undefined): boolean {
  if (!metadata || !Array.isArray(metadata.tiers)) return false;
  return metadata.tiers.some((entry) => {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) return false;
    const rec = entry as Record<string, unknown>;
    const minPax = typeof rec.minPax === "number" ? Math.trunc(rec.minPax) : NaN;
    const maxPax =
      rec.maxPax === null || rec.maxPax === undefined
        ? null
        : typeof rec.maxPax === "number"
          ? Math.trunc(rec.maxPax)
          : NaN;
    const priceMinor =
      typeof rec.priceMinor === "number" ? Math.trunc(rec.priceMinor) : NaN;
    return (
      Number.isFinite(minPax) &&
      minPax >= 1 &&
      (maxPax === null || (Number.isFinite(maxPax) && maxPax >= minPax)) &&
      isValidPositiveMinorPrice(priceMinor)
    );
  });
}

type TourPricingEvaluation = {
  state: TourPricingReadinessState;
  configuredLevels: number;
  completeLevels: number;
  missingAdultLevels: number;
  missingChildLevels: number;
  missingInfantLevels: number;
  allowChildren: boolean;
  allowInfants: boolean;
  pricingModel: string;
  hasAvailability: boolean;
};

function evaluateTourPricingReadiness(params: {
  pCfg: RawPricingConfigRow | undefined;
  primaryRule: RawPricingRuleRow | undefined;
  levelsByPax: ReadonlyMap<number, RawPricingLevelRow> | undefined;
  safeDefaultLevels: number;
  hasAvailability: boolean;
}): TourPricingEvaluation {
  const { pCfg, primaryRule, levelsByPax, safeDefaultLevels, hasAvailability } =
    params;

  const overrideSettings = parseTourPricingOverrideSettings(
    pCfg?.overrideSettings,
  );
  const { allowChildren, allowInfants } = overrideSettings.passengerTypes;

  const configuredLevels = pCfg
    ? pCfg.useGlobalDefaults
      ? safeDefaultLevels
      : Math.max(
          1,
          Math.floor(pCfg.tourPricingLevelCount ?? safeDefaultLevels),
        )
    : safeDefaultLevels;

  const pricingModel = primaryRule?.pricingModel ?? "adult_indexed";

  if (!pCfg || !primaryRule) {
    return {
      state: "unconfigured",
      configuredLevels,
      completeLevels: 0,
      missingAdultLevels: configuredLevels,
      missingChildLevels: allowChildren ? configuredLevels : 0,
      missingInfantLevels: allowInfants ? configuredLevels : 0,
      allowChildren,
      allowInfants,
      pricingModel,
      hasAvailability,
    };
  }

  if (pricingModel === "per_group" || pricingModel === "private_vehicle") {
    const groupPrice = primaryRule.groupPriceMinor ?? primaryRule.adultPriceMinor;
    const complete = isValidPositiveMinorPrice(groupPrice);
    return {
      state: complete ? "complete" : "unconfigured",
      configuredLevels: 1,
      completeLevels: complete ? 1 : 0,
      missingAdultLevels: complete ? 0 : 1,
      missingChildLevels: 0,
      missingInfantLevels: 0,
      allowChildren,
      allowInfants,
      pricingModel,
      hasAvailability,
    };
  }

  if (pricingModel === "tiered_group") {
    const complete = hasValidTierBracket(primaryRule.metadata);
    return {
      state: complete ? "complete" : "unconfigured",
      configuredLevels: 1,
      completeLevels: complete ? 1 : 0,
      missingAdultLevels: complete ? 0 : 1,
      missingChildLevels: 0,
      missingInfantLevels: 0,
      allowChildren,
      allowInfants,
      pricingModel,
      hasAvailability,
    };
  }

  if (pricingModel === "per_person") {
    const adultOk = isValidPositiveMinorPrice(primaryRule.adultPriceMinor);
    const childOk = !allowChildren || isValidPositiveMinorPrice(primaryRule.childPriceMinor);
    const infantOk = !allowInfants || isValidNonNegativeMinorPrice(primaryRule.infantPriceMinor);

    const anyRequiredPriced =
      adultOk || (allowChildren && isValidPositiveMinorPrice(primaryRule.childPriceMinor));

    const state: TourPricingReadinessState =
      adultOk && childOk && infantOk
        ? "complete"
        : anyRequiredPriced
          ? "incomplete"
          : "unconfigured";

    return {
      state,
      configuredLevels: 1,
      completeLevels: state === "complete" ? 1 : 0,
      missingAdultLevels: adultOk ? 0 : 1,
      missingChildLevels: childOk ? 0 : 1,
      missingInfantLevels: infantOk ? 0 : 1,
      allowChildren,
      allowInfants,
      pricingModel,
      hasAvailability,
    };
  }

  // Standard NGK model: adult_indexed (per-pax levels 1..configuredLevels)
  let completeLevels = 0;
  let anyPricedLevels = 0;
  let missingAdultLevels = 0;
  let missingChildLevels = 0;
  let missingInfantLevels = 0;

  for (let pax = 1; pax <= configuredLevels; pax += 1) {
    const lvl = levelsByPax?.get(pax);
    if (!lvl) {
      missingAdultLevels += 1;
      if (allowChildren) missingChildLevels += 1;
      if (allowInfants) missingInfantLevels += 1;
      continue;
    }

    const adultOk = isValidPositiveMinorPrice(lvl.adultPriceMinor);
    const childOk = !allowChildren || isValidPositiveMinorPrice(lvl.childPriceMinor);
    const infantOk =
      !allowInfants || isValidNonNegativeMinorPrice(lvl.infantPriceMinor);

    if (!adultOk) missingAdultLevels += 1;
    if (!childOk) missingChildLevels += 1;
    if (!infantOk) missingInfantLevels += 1;

    if (adultOk || (allowChildren && isValidPositiveMinorPrice(lvl.childPriceMinor))) {
      anyPricedLevels += 1;
    }

    if (adultOk && childOk && infantOk) {
      completeLevels += 1;
    }
  }

  let state: TourPricingReadinessState;
  if (anyPricedLevels === 0) {
    state = "unconfigured";
  } else if (completeLevels < configuredLevels) {
    state = "incomplete";
  } else {
    state = "complete";
  }

  return {
    state,
    configuredLevels,
    completeLevels,
    missingAdultLevels,
    missingChildLevels,
    missingInfantLevels,
    allowChildren,
    allowInfants,
    pricingModel,
    hasAvailability,
  };
}

function buildIncompletePricingDetail(evalResult: TourPricingEvaluation): string {
  const missingCategories: string[] = [];
  if (evalResult.missingAdultLevels > 0) {
    missingCategories.push(`Adult (${evalResult.missingAdultLevels})`);
  }
  if (evalResult.allowChildren && evalResult.missingChildLevels > 0) {
    missingCategories.push(`Child (${evalResult.missingChildLevels})`);
  }
  if (evalResult.allowInfants && evalResult.missingInfantLevels > 0) {
    missingCategories.push(`Infant (${evalResult.missingInfantLevels})`);
  }

  const suffix =
    missingCategories.length > 0
      ? ` Missing: ${missingCategories.join(", ")}.`
      : "";

  return `${evalResult.completeLevels} / ${evalResult.configuredLevels} configured passenger levels complete.${suffix}`;
}

/**
 * Pure computation of all Tours Manager Dashboard metrics, attention items,
 * recent updates, and catalogue breakdowns from live database rows.
 */
export function computeToursManagerDashboard(
  input: ComputeToursManagerDashboardInput,
): Omit<
  ToursManagerDashboardData,
  "migrationPending" | "pricingMigrationPending" | "loadError" | "permissions"
> {
  const safeDefaultLevels = Math.max(
    1,
    Math.min(100, Math.floor(input.defaultTourPricingLevels || 1)),
  );

  // 1. Variant-group-aware catalogue summary
  const { entries, variantGroupTourIds, variantGroupCount } =
    buildCatalogueEntries(input.tours, input.variantMembers);

  const catalogue: TourCatalogueSummary = {
    totalProducts: entries.length,
    publishedProducts: entries.filter((e) => e.status === "published").length,
    draftProducts: entries.filter((e) => e.status === "draft").length,
    archivedProducts: entries.filter((e) => e.status === "archived").length,
    totalRecords: input.tours.length,
    publishedRecords: input.tours.filter((t) => t.status === "published").length,
    draftRecords: input.tours.filter((t) => t.status === "draft").length,
    archivedRecords: input.tours.filter((t) => t.status === "archived").length,
    variantGroupCount,
  };

  // 2. Pricing & availability readiness (only when authorized and pricing tables available)
  const pricingConfigByTourId = new Map<string, RawPricingConfigRow>();
  for (const cfg of input.pricingConfigs) {
    if (!pricingConfigByTourId.has(cfg.tourId)) {
      pricingConfigByTourId.set(cfg.tourId, cfg);
    }
  }

  // Match tour-settings-loader.ts: among active rules sorted by priority ASC,
  // prefer adult_indexed, falling back to first active rule.
  const primaryRuleByConfigId = new Map<string, RawPricingRuleRow>();
  const sortedRules = [...input.pricingRules].sort(
    (a, b) => a.priority - b.priority,
  );
  for (const rule of sortedRules) {
    const existing = primaryRuleByConfigId.get(rule.pricingConfigId);
    if (!existing) {
      primaryRuleByConfigId.set(rule.pricingConfigId, rule);
    } else if (
      (existing.pricingModel ?? "adult_indexed") !== "adult_indexed" &&
      (rule.pricingModel ?? "adult_indexed") === "adult_indexed"
    ) {
      primaryRuleByConfigId.set(rule.pricingConfigId, rule);
    }
  }

  const levelsByRuleId = new Map<string, Map<number, RawPricingLevelRow>>();
  for (const lvl of input.pricingLevels) {
    if (!Number.isInteger(lvl.paxIndex) || lvl.paxIndex < 1) continue;
    let paxMap = levelsByRuleId.get(lvl.pricingRuleId);
    if (!paxMap) {
      paxMap = new Map<number, RawPricingLevelRow>();
      levelsByRuleId.set(lvl.pricingRuleId, paxMap);
    }
    paxMap.set(lvl.paxIndex, lvl);
  }

  const availabilityTourIds = new Set(
    input.availabilityConfigs.map((a) => a.tourId),
  );

  const pricingEvalByTourId = new Map<string, TourPricingEvaluation>();
  let pricingAvailability: TourPricingAvailabilitySummary | null = null;

  if (input.includePricing) {
    const activeTours = input.tours.filter((t) => t.status !== "archived");
    let pricingComplete = 0;
    let pricingIncomplete = 0;
    let pricingUnconfigured = 0;
    let availabilityConfigured = 0;
    let publishedRequiringPricingAttention = 0;

    for (const tour of activeTours) {
      const pCfg = pricingConfigByTourId.get(tour.id);
      const hasAvailability = availabilityTourIds.has(tour.id);
      if (hasAvailability) availabilityConfigured += 1;

      const primaryRule = pCfg
        ? primaryRuleByConfigId.get(pCfg.id)
        : undefined;
      const levelsByPax = primaryRule
        ? levelsByRuleId.get(primaryRule.id)
        : undefined;

      const evalResult = evaluateTourPricingReadiness({
        pCfg,
        primaryRule,
        levelsByPax,
        safeDefaultLevels,
        hasAvailability,
      });

      if (evalResult.state === "complete") {
        pricingComplete += 1;
      } else if (evalResult.state === "incomplete") {
        pricingIncomplete += 1;
      } else {
        pricingUnconfigured += 1;
      }

      if (tour.status === "published" && evalResult.state !== "complete") {
        publishedRequiringPricingAttention += 1;
      }

      pricingEvalByTourId.set(tour.id, evalResult);
    }

    pricingAvailability = {
      evaluatedTours: activeTours.length,
      pricingComplete,
      pricingIncomplete,
      pricingUnconfigured,
      availabilityConfigured,
      requiringPricingAttention: pricingIncomplete + pricingUnconfigured,
      publishedRequiringPricingAttention,
      defaultTourPricingLevels: safeDefaultLevels,
    };
  }

  // 3. Tours Requiring Attention (non-archived tours only)
  const allAttention: TourAttentionItem[] = [];

  for (const tour of input.tours) {
    if (tour.status === "archived") continue;
    const isVariantMember = variantGroupTourIds.has(tour.id);

    // Pricing issues on published tours (highest priority)
    if (input.includePricing && tour.status === "published") {
      const pricingEval = pricingEvalByTourId.get(tour.id);
      if (pricingEval?.state === "unconfigured") {
        allAttention.push({
          id: `${tour.id}:published_no_pricing`,
          tourId: tour.id,
          title: tour.title,
          status: tour.status,
          isVariantMember,
          severity: "high",
          issueType: "published_no_pricing",
          issueLabel: "No pricing configured",
          detail: `Published tour has 0 / ${pricingEval.configuredLevels} configured passenger levels priced.`,
          actionKind: "fix_pricing",
          actionHref: `/cmsadmin/dashboard/content/tours/${tour.id}/pricing-availability`,
        });
      } else if (pricingEval?.state === "incomplete") {
        allAttention.push({
          id: `${tour.id}:published_incomplete_pricing`,
          tourId: tour.id,
          title: tour.title,
          status: tour.status,
          isVariantMember,
          severity: "high",
          issueType: "published_incomplete_pricing",
          issueLabel: "Incomplete passenger pricing",
          detail: buildIncompletePricingDetail(pricingEval),
          actionKind: "fix_pricing",
          actionHref: `/cmsadmin/dashboard/content/tours/${tour.id}/pricing-availability`,
        });
      }
    }

    // Missing destination or category assignment
    if (!tour.destinationId || !tour.categoryId) {
      const missingParts: string[] = [];
      if (!tour.destinationId) missingParts.push("primary destination");
      if (!tour.categoryId) missingParts.push("tour category");
      allAttention.push({
        id: `${tour.id}:missing_assignment`,
        tourId: tour.id,
        title: tour.title,
        status: tour.status,
        isVariantMember,
        severity: "medium",
        issueType: "missing_assignment",
        issueLabel: "Missing taxonomy assignment",
        detail: `Missing ${missingParts.join(" and ")}.`,
        actionKind: "edit_tour",
        actionHref: `/cmsadmin/dashboard/content/tours/${tour.id}`,
      });
    } else {
      // Reuse existing publishing validation rules for remaining content checks
      const publishCheck = validateTourCanPublish({
        title: tour.title,
        slug: tour.slug,
        shortDescription: tour.shortDescription,
        destinationId: tour.destinationId,
        categoryId: tour.categoryId,
        tourTypeId: tour.tourTypeId,
      });

      if (!publishCheck.ok) {
        allAttention.push({
          id: `${tour.id}:incomplete_content`,
          tourId: tour.id,
          title: tour.title,
          status: tour.status,
          isVariantMember,
          severity: "medium",
          issueType: "incomplete_content",
          issueLabel: "Incomplete publishing content",
          detail: publishCheck.error,
          actionKind: "edit_tour",
          actionHref: `/cmsadmin/dashboard/content/tours/${tour.id}`,
        });
      } else if (tour.status === "draft") {
        allAttention.push({
          id: `${tour.id}:draft_unpublished`,
          tourId: tour.id,
          title: tour.title,
          status: tour.status,
          isVariantMember,
          severity: "info",
          issueType: "draft_unpublished",
          issueLabel: "Draft awaiting publication",
          detail: "Required English content is complete; ready to review and publish.",
          actionKind: "edit_tour",
          actionHref: `/cmsadmin/dashboard/content/tours/${tour.id}`,
        });
      }
    }
  }

  allAttention.sort((a, b) => {
    const sevDiff = SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity];
    if (sevDiff !== 0) return sevDiff;
    return a.title.localeCompare(b.title);
  });

  // 4. Recently Updated Tours
  const recentTours: RecentTourRow[] = [...input.tours]
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, MAX_RECENT_TOURS)
    .map((tour) => ({
      id: tour.id,
      title: tour.title,
      slug: tour.slug,
      destinationName: tour.destinationId
        ? (input.destinationNameById.get(tour.destinationId) ?? "Unassigned")
        : "Unassigned",
      status: tour.status,
      updatedAt: tour.updatedAt,
      isVariantMember: variantGroupTourIds.has(tour.id),
    }));

  // 5. Catalogue Breakdowns (variant-group-aware, active products)
  const byDestination = buildBreakdownBuckets(entries, (tour) => ({
    id: tour.destinationId ?? "__unassigned__",
    name: tour.destinationId
      ? (input.destinationNameById.get(tour.destinationId) ?? "Unassigned")
      : "Unassigned",
  }));

  const byCategory = buildBreakdownBuckets(entries, (tour) => ({
    id: tour.categoryId ?? "__unassigned__",
    name: tour.categoryId
      ? (input.categoryNameById.get(tour.categoryId) ?? "Unassigned")
      : "Unassigned",
  }));

  return {
    catalogue,
    pricingAvailability,
    attentionItems: allAttention.slice(0, MAX_ATTENTION_ITEMS),
    totalAttentionCount: allAttention.length,
    recentTours,
    byDestination,
    byCategory,
  };
}
