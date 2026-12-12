import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import type { VerifiedStaffContext } from "@/types/rbac";
import { canViewPricingEngine } from "@/lib/engines/permissions";
import {
  PRICING_ENGINE_SERVICE_CATEGORIES,
  classifyTourAvailabilityMode,
  classifyTourPricingMode,
  filterTourPricingRows,
  getTourPricingEditorHref,
  summarizeTourPricingRows,
  type PricingEngineTourRow,
} from "@/lib/engines/pricing-engine-overview";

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

const SAMPLE_TOURS: PricingEngineTourRow[] = [
  {
    tourId: "t-1",
    title: "Dubai Desert Safari",
    slug: "dubai-desert-safari",
    tourStatus: "published",
    destinationId: "dest-dubai",
    destinationName: "Dubai",
    pricingMode: "inheriting_global",
    availabilityMode: "inheriting_global",
    currencyCode: "USD",
    pricingLevelCount: 45,
    isRefundable: true,
    activeRuleCount: 1,
    configVersion: 2,
    updatedAt: "2026-12-10T00:00:00Z",
  },
  {
    tourId: "t-2",
    title: "Abu Dhabi Grand Mosque VIP",
    slug: "abu-dhabi-grand-mosque-vip",
    tourStatus: "published",
    destinationId: "dest-abudhabi",
    destinationName: "Abu Dhabi",
    pricingMode: "custom_override",
    availabilityMode: "custom_override",
    currencyCode: "AED",
    pricingLevelCount: 15,
    isRefundable: false,
    activeRuleCount: 2,
    configVersion: 5,
    updatedAt: "2026-12-10T00:00:00Z",
  },
  {
    tourId: "t-3",
    title: "Hatta Mountain Kayak",
    slug: "hatta-mountain-kayak",
    tourStatus: "draft",
    destinationId: "dest-dubai",
    destinationName: "Dubai",
    pricingMode: "not_configured",
    availabilityMode: "not_configured",
    currencyCode: null,
    pricingLevelCount: null,
    isRefundable: null,
    activeRuleCount: 0,
    configVersion: null,
    updatedAt: "2026-12-09T00:00:00Z",
  },
];

describe("Phase 7 — Pricing Engine RBAC", () => {
  it("denies null, inactive staff, non-staff accounts, and staff without pricing permissions", () => {
    assert.equal(canViewPricingEngine(null), false);
    assert.equal(canViewPricingEngine(undefined), false);
    assert.equal(
      canViewPricingEngine({
        ...makeStaff({ permissions: ["cms.content.manage"] }),
        status: "suspended",
      } as unknown as VerifiedStaffContext),
      false,
    );
    assert.equal(
      canViewPricingEngine({
        ...makeStaff({ permissions: ["tms.tours.manage"] }),
        accountType: "agent",
      } as unknown as VerifiedStaffContext),
      false,
    );
    assert.equal(
      canViewPricingEngine(makeStaff({ permissions: ["cms.media.manage"] })),
      false,
    );
  });

  it("allows super_admin, cms.content.manage, and tms.tours.manage", () => {
    assert.equal(
      canViewPricingEngine(makeStaff({ roleSlugs: ["super_admin"], permissions: [] })),
      true,
    );
    assert.equal(
      canViewPricingEngine(makeStaff({ permissions: ["cms.content.manage"] })),
      true,
    );
    assert.equal(
      canViewPricingEngine(makeStaff({ permissions: ["tms.tours.manage"] })),
      true,
    );
  });
});

describe("Phase 7 — Inheritance classification, summaries & filters", () => {
  it("classifies global inheritance, custom overrides, and unconfigured services accurately", () => {
    assert.equal(classifyTourPricingMode(null), "not_configured");
    assert.equal(classifyTourPricingMode({ useGlobalDefaults: true }), "inheriting_global");
    assert.equal(classifyTourPricingMode({ useGlobalDefaults: false }), "custom_override");

    assert.equal(classifyTourAvailabilityMode(null), "not_configured");
    assert.equal(classifyTourAvailabilityMode({ useGlobalDefaults: true }), "inheriting_global");
    assert.equal(classifyTourAvailabilityMode({ useGlobalDefaults: false }), "custom_override");
  });

  it("computes exact tour summary counts without fabricating values", () => {
    const summary = summarizeTourPricingRows(SAMPLE_TOURS);
    assert.deepEqual(summary, {
      totalTours: 3,
      inheritingGlobal: 1,
      customOverride: 1,
      notConfigured: 1,
    });
  });

  it("filters tours by search query, destination, pricing mode, and tour status", () => {
    assert.equal(
      filterTourPricingRows(SAMPLE_TOURS, {
        search: "mosque",
        destinationId: "all",
        pricingMode: "all",
        tourStatus: "all",
      }).length,
      1,
    );

    assert.equal(
      filterTourPricingRows(SAMPLE_TOURS, {
        search: "",
        destinationId: "dest-dubai",
        pricingMode: "all",
        tourStatus: "all",
      }).length,
      2,
    );

    const customOnly = filterTourPricingRows(SAMPLE_TOURS, {
      search: "",
      destinationId: "all",
      pricingMode: "custom_override",
      tourStatus: "all",
    });
    assert.deepEqual(
      customOnly.map((r) => r.tourId),
      ["t-2"],
    );

    const draftOnly = filterTourPricingRows(SAMPLE_TOURS, {
      search: "",
      destinationId: "all",
      pricingMode: "not_configured",
      tourStatus: "draft",
    });
    assert.deepEqual(
      draftOnly.map((r) => r.tourId),
      ["t-3"],
    );
  });

  it("marks only Tours as implemented and keeps Packages, Hotels, and Transfers as planned", () => {
    const implemented = PRICING_ENGINE_SERVICE_CATEGORIES.filter(
      (c) => c.status === "implemented",
    ).map((c) => c.serviceType);
    const planned = PRICING_ENGINE_SERVICE_CATEGORIES.filter(
      (c) => c.status === "planned",
    ).map((c) => c.serviceType);

    assert.deepEqual(implemented, ["tour"]);
    assert.deepEqual(planned, ["package", "hotel", "transfer"]);
  });

  it("builds safe individual tour pricing editor links", () => {
    assert.equal(
      getTourPricingEditorHref("abc-123"),
      "/cmsadmin/dashboard/content/tours/abc-123/pricing-availability",
    );
  });
});

describe("Phase 7 — Route, navigation & security wiring", () => {
  it("wires Pricing Engine into CmsDashboardShell navigation and header title", () => {
    const shell = fs.readFileSync(
      path.join(ROOT, "src/components/cms/CmsDashboardShell.tsx"),
      "utf8",
    );
    assert.match(shell, /href:\s*"\/cmsadmin\/dashboard\/pricing-booking\/pricing-engine"/);
    assert.match(shell, /pathname\.startsWith\("\/cmsadmin\/dashboard\/pricing-booking\/pricing-engine"\)/);
  });

  it("enforces server-side auth & RBAC on the Pricing Engine page without service_role", () => {
    const pageSrc = fs.readFileSync(
      path.join(ROOT, "src/app/cmsadmin/dashboard/pricing-booking/pricing-engine/page.tsx"),
      "utf8",
    );
    const loaderSrc = fs.readFileSync(
      path.join(ROOT, "src/lib/engines/pricing-engine-loader.ts"),
      "utf8",
    );
    const clientSrc = fs.readFileSync(
      path.join(ROOT, "src/components/cms/PricingEngineClient.tsx"),
      "utf8",
    );

    assert.match(pageSrc, /getCachedVerifiedCmsContext/);
    assert.match(pageSrc, /canViewPricingEngine/);
    assert.match(pageSrc, /Permission Required/);
    assert.doesNotMatch(pageSrc, /createSupabaseAdminClient/);

    assert.match(loaderSrc, /import "server-only"/);
    assert.match(loaderSrc, /loadPricingAvailabilitySettings/);
    assert.doesNotMatch(loaderSrc, /createSupabaseAdminClient/);

    assert.match(clientSrc, /\/cmsadmin\/dashboard\/settings\/pricing-availability/);
    assert.match(clientSrc, /\/cmsadmin\/dashboard\/pricing-booking\/bulk-price-editor/);
    assert.match(clientSrc, /getTourPricingEditorHref/);
  });
});
