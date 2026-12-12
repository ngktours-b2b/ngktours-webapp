import type { EngineServiceType } from "@/types/booking-engine";

export type PricingEngineCategoryStatus = "implemented" | "planned";

export interface PricingEngineCategoryCard {
  serviceType: EngineServiceType;
  label: string;
  description: string;
  status: PricingEngineCategoryStatus;
  icon: string;
}

export const PRICING_ENGINE_SERVICE_CATEGORIES: readonly PricingEngineCategoryCard[] =
  [
    {
      serviceType: "tour",
      label: "Tours",
      description:
        "Adult/Child pax-level pricing (1–45+ levels), refundable rules, seasonal availability, and Bulk Price Editor.",
      status: "implemented",
      icon: "tour",
    },
    {
      serviceType: "package",
      label: "Packages",
      description:
        "Multi-component package pricing rules and overrides. Engine integration planned for a future phase.",
      status: "planned",
      icon: "luggage",
    },
    {
      serviceType: "hotel",
      label: "Hotels",
      description:
        "Room-night rate plans, occupancy tiers, and meal-plan pricing. Engine integration planned for a future phase.",
      status: "planned",
      icon: "hotel",
    },
    {
      serviceType: "transfer",
      label: "Transfers",
      description:
        "Vehicle-class and route-based transfer pricing rules. Engine integration planned for a future phase.",
      status: "planned",
      icon: "directions_car",
    },
  ] as const;

export type TourPricingInheritanceMode =
  | "inheriting_global"
  | "custom_override"
  | "not_configured";

export type TourAvailabilityInheritanceMode =
  | "inheriting_global"
  | "custom_override"
  | "not_configured";

export interface PricingEngineTourRow {
  tourId: string;
  title: string;
  slug: string;
  tourStatus: string;
  destinationId: string | null;
  destinationName: string;
  pricingMode: TourPricingInheritanceMode;
  availabilityMode: TourAvailabilityInheritanceMode;
  currencyCode: string | null;
  pricingLevelCount: number | null;
  isRefundable: boolean | null;
  activeRuleCount: number;
  configVersion: number | null;
  updatedAt: string | null;
}

export interface PricingEngineTourSummary {
  totalTours: number;
  inheritingGlobal: number;
  customOverride: number;
  notConfigured: number;
}

export interface PricingEngineGlobalSummary {
  baseCurrency: string;
  defaultTimezone: string;
  defaultTourPricingLevels: number;
  defaultIsRefundable: boolean;
  defaultTaxRateBps: number;
  taxInclusive: boolean;
  defaultCutoffHours: number;
  defaultHoldMinutes: number;
  defaultConfirmationMode: "instant" | "on_request";
  cancellationWindowCount: number;
  updatedAt: string;
}

export interface PricingEngineOverviewPermissions {
  canManageGlobalDefaults: boolean;
  canManageTourPricing: boolean;
  canViewBulkPriceEditor: boolean;
}

export interface PricingEngineOverviewData {
  migrationPending: boolean;
  loadError: string | null;
  globalSummary: PricingEngineGlobalSummary;
  destinations: Array<{ id: string; name: string }>;
  tours: PricingEngineTourRow[];
  tourSummary: PricingEngineTourSummary;
  permissions: PricingEngineOverviewPermissions;
}

export interface TourPricingFilterCriteria {
  search: string;
  destinationId: string;
  pricingMode: "all" | TourPricingInheritanceMode;
  tourStatus: "all" | "published" | "draft" | "archived";
}

export function classifyTourPricingMode(
  config: { useGlobalDefaults: boolean } | null | undefined,
): TourPricingInheritanceMode {
  if (!config) return "not_configured";
  return config.useGlobalDefaults ? "inheriting_global" : "custom_override";
}

export function classifyTourAvailabilityMode(
  config: { useGlobalDefaults: boolean } | null | undefined,
): TourAvailabilityInheritanceMode {
  if (!config) return "not_configured";
  return config.useGlobalDefaults ? "inheriting_global" : "custom_override";
}

export function summarizeTourPricingRows(
  rows: readonly PricingEngineTourRow[],
): PricingEngineTourSummary {
  let inheritingGlobal = 0;
  let customOverride = 0;
  let notConfigured = 0;

  for (const row of rows) {
    if (row.pricingMode === "inheriting_global") inheritingGlobal += 1;
    else if (row.pricingMode === "custom_override") customOverride += 1;
    else notConfigured += 1;
  }

  return {
    totalTours: rows.length,
    inheritingGlobal,
    customOverride,
    notConfigured,
  };
}

export function filterTourPricingRows(
  rows: readonly PricingEngineTourRow[],
  criteria: TourPricingFilterCriteria,
): PricingEngineTourRow[] {
  const q = criteria.search.trim().toLowerCase();

  return rows.filter((row) => {
    if (
      criteria.destinationId !== "all" &&
      row.destinationId !== criteria.destinationId
    ) {
      return false;
    }

    if (
      criteria.pricingMode !== "all" &&
      row.pricingMode !== criteria.pricingMode
    ) {
      return false;
    }

    if (
      criteria.tourStatus !== "all" &&
      row.tourStatus.toLowerCase() !== criteria.tourStatus
    ) {
      return false;
    }

    if (q) {
      const haystack = `${row.title} ${row.slug} ${row.destinationName}`.toLowerCase();
      if (!haystack.includes(q)) return false;
    }

    return true;
  });
}

export function getTourPricingEditorHref(tourId: string): string {
  return `/cmsadmin/dashboard/content/tours/${encodeURIComponent(tourId)}/pricing-availability`;
}
