import assert from "node:assert/strict";
import test from "node:test";
import {
  computeToursManagerDashboard,
  type RawTourDashboardRow,
} from "@/lib/cms/tours-manager-dashboard";

function makeTour(
  overrides: Partial<RawTourDashboardRow> & { id: string; title: string },
): RawTourDashboardRow {
  return {
    slug: overrides.id,
    status: "published",
    shortDescription: "Guided desert experience with hotel transfers included.",
    destinationId: "dest-dubai",
    categoryId: "cat-safari",
    tourTypeId: "type-private",
    publishedAt: "2026-01-10T10:00:00Z",
    updatedAt: "2026-02-01T10:00:00Z",
    ...overrides,
  };
}

test("variant groups count as a single catalogue product with published > draft > archived precedence", () => {
  const tours: RawTourDashboardRow[] = [
    makeTour({ id: "t1", title: "Desert Safari Standard", status: "published" }),
    makeTour({ id: "t2", title: "Desert Safari VIP", status: "draft" }),
    makeTour({ id: "t3", title: "City Tour Morning", status: "draft" }),
    makeTour({ id: "t4", title: "City Tour Evening", status: "draft" }),
    makeTour({ id: "t5", title: "Old Tour", status: "archived" }),
    makeTour({ id: "t6", title: "Yacht Cruise", status: "published" }),
  ];

  const result = computeToursManagerDashboard({
    tours,
    variantMembers: [
      { groupId: "gA", tourId: "t1", isPrimary: true, sortOrder: 10 },
      { groupId: "gA", tourId: "t2", isPrimary: false, sortOrder: 20 },
      { groupId: "gB", tourId: "t3", isPrimary: true, sortOrder: 10 },
      { groupId: "gB", tourId: "t4", isPrimary: false, sortOrder: 20 },
    ],
    destinationNameById: new Map([["dest-dubai", "Dubai"]]),
    categoryNameById: new Map([["cat-safari", "Desert Safari"]]),
    defaultTourPricingLevels: 45,
    includePricing: false,
    pricingConfigs: [],
    pricingRules: [],
    pricingLevels: [],
    availabilityConfigs: [],
  });

  assert.equal(result.catalogue.totalProducts, 4);
  assert.equal(result.catalogue.publishedProducts, 2);
  assert.equal(result.catalogue.draftProducts, 1);
  assert.equal(result.catalogue.archivedProducts, 1);
  assert.equal(result.catalogue.totalRecords, 6);
  assert.equal(result.catalogue.variantGroupCount, 2);
  assert.equal(result.pricingAvailability, null);

  assert.equal(result.byDestination.length, 1);
  assert.equal(result.byDestination[0]?.count, 3);
  assert.equal(result.byDestination[0]?.publishedCount, 2);
  assert.equal(result.byDestination[0]?.draftCount, 1);
});

test("pricing readiness: adult-only, adult+child, and adult+child+infant configurations", () => {
  const tours: RawTourDashboardRow[] = [
    makeTour({ id: "t-adult-only", title: "Adult Only Tour" }),
    makeTour({ id: "t-adult-child", title: "Adult + Child Tour" }),
    makeTour({ id: "t-all-pax", title: "Adult + Child + Infant Tour" }),
  ];

  const result = computeToursManagerDashboard({
    tours,
    variantMembers: [],
    destinationNameById: new Map([["dest-dubai", "Dubai"]]),
    categoryNameById: new Map([["cat-safari", "Desert Safari"]]),
    defaultTourPricingLevels: 2,
    includePricing: true,
    pricingConfigs: [
      {
        id: "cfg-adult-only",
        tourId: "t-adult-only",
        useGlobalDefaults: true,
        tourPricingLevelCount: null,
        overrideSettings: {
          passengerTypes: {
            allowAdults: true,
            allowChildren: false,
            allowInfants: false,
          },
        },
      },
      {
        id: "cfg-adult-child",
        tourId: "t-adult-child",
        useGlobalDefaults: true,
        tourPricingLevelCount: null,
        overrideSettings: {
          passengerTypes: {
            allowAdults: true,
            allowChildren: true,
            allowInfants: false,
          },
        },
      },
      {
        id: "cfg-all-pax",
        tourId: "t-all-pax",
        useGlobalDefaults: true,
        tourPricingLevelCount: null,
        overrideSettings: {
          passengerTypes: {
            allowAdults: true,
            allowChildren: true,
            allowInfants: true,
          },
        },
      },
    ],
    pricingRules: [
      { id: "r-adult-only", pricingConfigId: "cfg-adult-only", priority: 10, pricingModel: "adult_indexed" },
      { id: "r-adult-child", pricingConfigId: "cfg-adult-child", priority: 10, pricingModel: "adult_indexed" },
      { id: "r-all-pax", pricingConfigId: "cfg-all-pax", priority: 10, pricingModel: "adult_indexed" },
    ],
    pricingLevels: [
      // Adult-only: child=0 and infant=null must NOT mark incomplete because both are disabled
      { pricingRuleId: "r-adult-only", paxIndex: 1, adultPriceMinor: 10000, childPriceMinor: 0, infantPriceMinor: null },
      { pricingRuleId: "r-adult-only", paxIndex: 2, adultPriceMinor: 9000, childPriceMinor: null, infantPriceMinor: null },
      // Adult + Child: infant=null must NOT mark incomplete because infant is disabled
      { pricingRuleId: "r-adult-child", paxIndex: 1, adultPriceMinor: 10000, childPriceMinor: 6000, infantPriceMinor: null },
      { pricingRuleId: "r-adult-child", paxIndex: 2, adultPriceMinor: 9000, childPriceMinor: 5500, infantPriceMinor: null },
      // Adult + Child + Infant: infant=0 (free infant) and positive infant price are both valid
      { pricingRuleId: "r-all-pax", paxIndex: 1, adultPriceMinor: 10000, childPriceMinor: 6000, infantPriceMinor: 0 },
      { pricingRuleId: "r-all-pax", paxIndex: 2, adultPriceMinor: 9000, childPriceMinor: 5500, infantPriceMinor: 1000 },
    ],
    availabilityConfigs: [],
  });

  assert.ok(result.pricingAvailability);
  assert.equal(result.pricingAvailability.pricingComplete, 3);
  assert.equal(result.pricingAvailability.pricingIncomplete, 0);
  assert.equal(result.pricingAvailability.pricingUnconfigured, 0);
  assert.equal(result.attentionItems.length, 0);
});

test("pricing readiness: flags missing required Child, Adult, or Infant prices as incomplete (never complete)", () => {
  const tours: RawTourDashboardRow[] = [
    makeTour({ id: "t-missing-child", title: "Missing Child Price Tour" }),
    makeTour({ id: "t-missing-adult", title: "Missing Adult Price Tour" }),
    makeTour({ id: "t-missing-infant", title: "Missing Infant Price Tour" }),
  ];

  const result = computeToursManagerDashboard({
    tours,
    variantMembers: [],
    destinationNameById: new Map([["dest-dubai", "Dubai"]]),
    categoryNameById: new Map([["cat-safari", "Desert Safari"]]),
    defaultTourPricingLevels: 2,
    includePricing: true,
    pricingConfigs: [
      {
        id: "cfg-mc",
        tourId: "t-missing-child",
        useGlobalDefaults: true,
        tourPricingLevelCount: null,
        // Default overrideSettings enables children & infants
        overrideSettings: {},
      },
      {
        id: "cfg-ma",
        tourId: "t-missing-adult",
        useGlobalDefaults: true,
        tourPricingLevelCount: null,
        overrideSettings: {
          passengerTypes: { allowAdults: true, allowChildren: true, allowInfants: false },
        },
      },
      {
        id: "cfg-mi",
        tourId: "t-missing-infant",
        useGlobalDefaults: true,
        tourPricingLevelCount: null,
        overrideSettings: {
          passengerTypes: { allowAdults: true, allowChildren: true, allowInfants: true },
        },
      },
    ],
    pricingRules: [
      { id: "r-mc", pricingConfigId: "cfg-mc", priority: 10, pricingModel: "adult_indexed" },
      { id: "r-ma", pricingConfigId: "cfg-ma", priority: 10, pricingModel: "adult_indexed" },
      { id: "r-mi", pricingConfigId: "cfg-mi", priority: 10, pricingModel: "adult_indexed" },
    ],
    pricingLevels: [
      // Missing child price on pax 2 (childPriceMinor=0 when allowChildren=true)
      { pricingRuleId: "r-mc", paxIndex: 1, adultPriceMinor: 10000, childPriceMinor: 6000, infantPriceMinor: 0 },
      { pricingRuleId: "r-mc", paxIndex: 2, adultPriceMinor: 9000, childPriceMinor: 0, infantPriceMinor: 0 },
      // Missing adult price on pax 2 (adultPriceMinor=0)
      { pricingRuleId: "r-ma", paxIndex: 1, adultPriceMinor: 10000, childPriceMinor: 6000, infantPriceMinor: 0 },
      { pricingRuleId: "r-ma", paxIndex: 2, adultPriceMinor: 0, childPriceMinor: 5500, infantPriceMinor: 0 },
      // Missing/invalid infant price on pax 2 (infantPriceMinor=null when allowInfants=true)
      { pricingRuleId: "r-mi", paxIndex: 1, adultPriceMinor: 10000, childPriceMinor: 6000, infantPriceMinor: 0 },
      { pricingRuleId: "r-mi", paxIndex: 2, adultPriceMinor: 9000, childPriceMinor: 5500, infantPriceMinor: null },
    ],
    availabilityConfigs: [],
  });

  assert.ok(result.pricingAvailability);
  assert.equal(result.pricingAvailability.pricingComplete, 0);
  assert.equal(result.pricingAvailability.pricingIncomplete, 3);
  assert.equal(result.pricingAvailability.pricingUnconfigured, 0);
  assert.equal(result.pricingAvailability.publishedRequiringPricingAttention, 3);

  const mcAttention = result.attentionItems.find((i) => i.tourId === "t-missing-child");
  const maAttention = result.attentionItems.find((i) => i.tourId === "t-missing-adult");
  const miAttention = result.attentionItems.find((i) => i.tourId === "t-missing-infant");

  assert.ok(mcAttention?.detail.includes("Child (1)"));
  assert.ok(maAttention?.detail.includes("Adult (1)"));
  assert.ok(miAttention?.detail.includes("Infant (1)"));
});

test("pricing readiness: distinguishes fully populated, partially populated, and unconfigured passenger levels", () => {
  const tours: RawTourDashboardRow[] = [
    makeTour({ id: "t-complete", title: "Complete Tour", status: "published" }),
    makeTour({ id: "t-incomplete", title: "Incomplete Tour", status: "published" }),
    makeTour({ id: "t-empty", title: "Empty Levels Tour", status: "published" }),
    makeTour({ id: "t-nocfg", title: "Draft No Config", status: "draft" }),
    makeTour({ id: "t-archived", title: "Archived Tour", status: "archived" }),
  ];

  const result = computeToursManagerDashboard({
    tours,
    variantMembers: [],
    destinationNameById: new Map([["dest-dubai", "Dubai"]]),
    categoryNameById: new Map([["cat-safari", "Desert Safari"]]),
    defaultTourPricingLevels: 5,
    includePricing: true,
    pricingConfigs: [
      {
        id: "cfg-1",
        tourId: "t-complete",
        useGlobalDefaults: false,
        tourPricingLevelCount: 3,
      },
      {
        id: "cfg-2",
        tourId: "t-incomplete",
        useGlobalDefaults: true,
        tourPricingLevelCount: 2, // ignored because useGlobalDefaults=true => 5
      },
      {
        id: "cfg-3",
        tourId: "t-empty",
        useGlobalDefaults: true,
        tourPricingLevelCount: null,
      },
    ],
    pricingRules: [
      { id: "rule-1", pricingConfigId: "cfg-1", priority: 10, pricingModel: "adult_indexed" },
      { id: "rule-2", pricingConfigId: "cfg-2", priority: 10, pricingModel: "adult_indexed" },
      { id: "rule-3", pricingConfigId: "cfg-3", priority: 10, pricingModel: "adult_indexed" },
    ],
    pricingLevels: [
      // Complete: pax 1..3 with adult, child, and infant
      { pricingRuleId: "rule-1", paxIndex: 1, adultPriceMinor: 10000, childPriceMinor: 6000, infantPriceMinor: 0 },
      { pricingRuleId: "rule-1", paxIndex: 2, adultPriceMinor: 9500, childPriceMinor: 5500, infantPriceMinor: 0 },
      { pricingRuleId: "rule-1", paxIndex: 3, adultPriceMinor: 9000, childPriceMinor: 5000, infantPriceMinor: 0 },
      // Incomplete: only pax 1..3 out of 5 configured
      { pricingRuleId: "rule-2", paxIndex: 1, adultPriceMinor: 10000, childPriceMinor: 6000, infantPriceMinor: 0 },
      { pricingRuleId: "rule-2", paxIndex: 2, adultPriceMinor: 9500, childPriceMinor: 5500, infantPriceMinor: 0 },
      { pricingRuleId: "rule-2", paxIndex: 3, adultPriceMinor: 9000, childPriceMinor: 5000, infantPriceMinor: 0 },
    ],
    availabilityConfigs: [
      { id: "avail-1", tourId: "t-complete" },
      { id: "avail-2", tourId: "t-incomplete" },
    ],
  });

  assert.ok(result.pricingAvailability);
  assert.equal(result.pricingAvailability.evaluatedTours, 4);
  assert.equal(result.pricingAvailability.pricingComplete, 1);
  assert.equal(result.pricingAvailability.pricingIncomplete, 1);
  assert.equal(result.pricingAvailability.pricingUnconfigured, 2);
  assert.equal(result.pricingAvailability.availabilityConfigured, 2);
  assert.equal(result.pricingAvailability.requiringPricingAttention, 3);
  assert.equal(result.pricingAvailability.publishedRequiringPricingAttention, 2);

  const highIssues = result.attentionItems.filter((i) => i.severity === "high");
  assert.equal(highIssues.length, 2);
  assert.deepEqual(
    highIssues.map((i) => i.issueType).sort(),
    ["published_incomplete_pricing", "published_no_pricing"],
  );
});

test("attention items flag missing taxonomy and incomplete publishing content using validateTourCanPublish", () => {
  const tours: RawTourDashboardRow[] = [
    makeTour({
      id: "t-missing-dest",
      title: "Missing Dest",
      status: "draft",
      destinationId: null,
    }),
    makeTour({
      id: "t-short-desc",
      title: "Short Desc",
      status: "draft",
      shortDescription: "Too short",
    }),
  ];

  const result = computeToursManagerDashboard({
    tours,
    variantMembers: [],
    destinationNameById: new Map([["dest-dubai", "Dubai"]]),
    categoryNameById: new Map([["cat-safari", "Desert Safari"]]),
    defaultTourPricingLevels: 45,
    includePricing: false,
    pricingConfigs: [],
    pricingRules: [],
    pricingLevels: [],
    availabilityConfigs: [],
  });

  assert.equal(result.attentionItems.length, 2);
  assert.equal(result.attentionItems[0]?.issueType, "missing_assignment");
  assert.equal(result.attentionItems[1]?.issueType, "incomplete_content");
});

test("handles empty database gracefully", () => {
  const result = computeToursManagerDashboard({
    tours: [],
    variantMembers: [],
    destinationNameById: new Map(),
    categoryNameById: new Map(),
    defaultTourPricingLevels: 45,
    includePricing: true,
    pricingConfigs: [],
    pricingRules: [],
    pricingLevels: [],
    availabilityConfigs: [],
  });

  assert.equal(result.catalogue.totalProducts, 0);
  assert.equal(result.pricingAvailability?.evaluatedTours, 0);
  assert.equal(result.attentionItems.length, 0);
  assert.equal(result.recentTours.length, 0);
  assert.equal(result.byDestination.length, 0);
  assert.equal(result.byCategory.length, 0);
});
