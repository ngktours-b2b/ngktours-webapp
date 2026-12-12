import assert from "node:assert/strict";
import test from "node:test";
import {
  buildDestinationTree,
  computeHierarchicalServiceCounts,
  filterDestinationTree,
  flattenDestinationTree,
  type ServiceDestinationAssociation,
} from "@/lib/cms/destination-hierarchy";
import type { CmsDestination } from "@/types/media";

function makeDest(overrides: Partial<CmsDestination> & { id: string; name: string }): CmsDestination {
  return {
    slug: overrides.name.toLowerCase().replace(/\s+/g, "-"),
    countryCode: "AE",
    isActive: true,
    sortOrder: 100,
    parentId: null,
    destinationType: "city",
    translations: {},
    coverMediaAssetId: null,
    ...overrides,
  };
}

const UAE = makeDest({ id: "uae", name: "United Arab Emirates", destinationType: "country", sortOrder: 10 });
const DUBAI = makeDest({ id: "dubai", name: "Dubai", parentId: "uae", destinationType: "city", sortOrder: 10, translations: { ar: { name: "دبي" } } });
const MARINA = makeDest({ id: "marina", name: "Dubai Marina", parentId: "dubai", destinationType: "area", sortOrder: 10 });
const ABU_DHABI = makeDest({ id: "abudhabi", name: "Abu Dhabi", parentId: "uae", destinationType: "city", sortOrder: 20 });
const FUJAIRAH = makeDest({ id: "fujairah", name: "Fujairah", parentId: "uae", destinationType: "city", sortOrder: 30 });
const OMAN = makeDest({ id: "oman", name: "Oman", countryCode: "OM", destinationType: "country", sortOrder: 20 });

const SAMPLE_DESTINATIONS: CmsDestination[] = [
  FUJAIRAH,
  MARINA,
  OMAN,
  ABU_DHABI,
  UAE,
  DUBAI,
];

test("buildDestinationTree builds multi-level hierarchy (Country -> City -> Area) sorted by sortOrder & name", () => {
  const roots = buildDestinationTree(SAMPLE_DESTINATIONS);
  assert.equal(roots.length, 2);
  assert.equal(roots[0].destination.id, "uae");
  assert.equal(roots[1].destination.id, "oman");

  assert.deepEqual(
    roots[0].children.map((c) => c.destination.id),
    ["dubai", "abudhabi", "fujairah"],
  );
  assert.equal(roots[0].children[0].depth, 1);
  assert.equal(roots[0].children[0].children.length, 1);
  assert.equal(roots[0].children[0].children[0].destination.id, "marina");
  assert.equal(roots[0].children[0].children[0].depth, 2);
  assert.equal(roots[0].descendantCount, 4);
});

test("filterDestinationTree matches child/area/translated names and auto-expands ancestors", () => {
  const roots = buildDestinationTree(SAMPLE_DESTINATIONS);

  const marinaSearch = filterDestinationTree(roots, "marina");
  assert.equal(marinaSearch.nodes.length, 1);
  assert.equal(marinaSearch.nodes[0].destination.id, "uae");
  assert.equal(marinaSearch.nodes[0].children.length, 1);
  assert.equal(marinaSearch.nodes[0].children[0].destination.id, "dubai");
  assert.equal(marinaSearch.nodes[0].children[0].children[0].destination.id, "marina");
  assert.equal(marinaSearch.autoExpandedIds.has("uae"), true);
  assert.equal(marinaSearch.autoExpandedIds.has("dubai"), true);

  // Arabic translation search
  const arabicSearch = filterDestinationTree(roots, "دبي");
  assert.equal(arabicSearch.nodes.length, 1);
  assert.equal(arabicSearch.nodes[0].children[0].destination.id, "dubai");
});

test("flattenDestinationTree respects expanded/collapsed state", () => {
  const roots = buildDestinationTree(SAMPLE_DESTINATIONS);

  // Collapsed: only root countries visible
  const collapsed = flattenDestinationTree(roots, new Set());
  assert.deepEqual(
    collapsed.map((n) => n.destination.id),
    ["uae", "oman"],
  );

  // Expand UAE only: cities visible, Marina still collapsed under Dubai
  const uaeOpen = flattenDestinationTree(roots, new Set(["uae"]));
  assert.deepEqual(
    uaeOpen.map((n) => n.destination.id),
    ["uae", "dubai", "abudhabi", "fujairah", "oman"],
  );

  // Expand UAE + Dubai: Marina also visible
  const allOpen = flattenDestinationTree(roots, new Set(["uae", "dubai"]));
  assert.deepEqual(
    allOpen.map((n) => n.destination.id),
    ["uae", "dubai", "marina", "abudhabi", "fujairah", "oman"],
  );
});

test("computeHierarchicalServiceCounts aggregates recursively without double-counting parent+child links and preserves direct parent links", () => {
  const associations: ServiceDestinationAssociation[] = [
    // 1. Multi-city tour covering Dubai + Abu Dhabi -> counts once under each city (UAE childrenTotal += 2)
    { serviceId: "t1", status: "published", destinationIds: ["dubai", "abudhabi"] },
    // 2. Tour linked to BOTH UAE (primary) and Dubai (additional) -> counted under Dubai ONLY, NOT double-counted on UAE
    { serviceId: "t2", status: "published", destinationIds: ["uae", "dubai"] },
    // 3. Tour linked to Dubai Marina (area under Dubai) -> counts under Marina, rolls up to Dubai & UAE
    { serviceId: "t3", status: "published", destinationIds: ["marina"] },
    // 4. Tour linked directly to UAE ONLY (no child city) -> preserved transparently as direct=1 on UAE
    { serviceId: "t4", status: "published", destinationIds: ["uae"] },
    // 5. Draft tour in Abu Dhabi -> counted in draft, NOT in published
    { serviceId: "t5", status: "draft", destinationIds: ["abudhabi"] },
    // 6. Archived tour in Fujairah -> excluded completely
    { serviceId: "t6", status: "archived", destinationIds: ["fujairah"] },
  ];

  const counts = computeHierarchicalServiceCounts(SAMPLE_DESTINATIONS, associations);

  // Marina: t3
  assert.deepEqual(counts["marina"].published, { direct: 1, childrenTotal: 0, total: 1 });

  // Dubai: t1 + t2 (direct=2) + Marina (childrenTotal=1) => total=3
  assert.deepEqual(counts["dubai"].published, { direct: 2, childrenTotal: 1, total: 3 });

  // Abu Dhabi: t1 (published=1), t5 (draft=1)
  assert.deepEqual(counts["abudhabi"].published, { direct: 1, childrenTotal: 0, total: 1 });
  assert.deepEqual(counts["abudhabi"].draft, { direct: 1, childrenTotal: 0, total: 1 });

  // Fujairah: archived excluded => 0
  assert.deepEqual(counts["fujairah"].published, { direct: 0, childrenTotal: 0, total: 0 });
  assert.deepEqual(counts["fujairah"].draft, { direct: 0, childrenTotal: 0, total: 0 });

  // UAE: childrenTotal = Dubai(3) + AbuDhabi(1) + Fujairah(0) = 4; direct = t4 (1, NOT t2!) => total = 5
  assert.deepEqual(counts["uae"].published, { direct: 1, childrenTotal: 4, total: 5 });
  assert.deepEqual(counts["uae"].draft, { direct: 0, childrenTotal: 1, total: 1 });

  // Oman: 0
  assert.deepEqual(counts["oman"].published, { direct: 0, childrenTotal: 0, total: 0 });
});
