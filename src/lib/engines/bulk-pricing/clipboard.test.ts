import assert from "node:assert/strict";
import test from "node:test";
import type { BulkEditableServiceRow } from "@/types/bulk-pricing";
import {
  parseClipboardPriceCell,
  parseSpreadsheetClipboard,
  planMatrixPaste,
} from "./clipboard";
import { buildBulkPriceMatrixModel } from "./matrix";

function makeMatrixServices(): BulkEditableServiceRow[] {
  return [
    {
      serviceType: "tour",
      serviceId: "tour-1",
      tourId: "tour-1",
      title: "Half Day Classic Dubai",
      slug: "dxb-hd-mix",
      serviceCode: "DXB-HD-MIX",
      tourUpdatedAt: "2026-12-01T10:00:00Z",
      destinationId: "dest-1",
      destinationName: "Dubai",
      pricingConfigId: "cfg-1",
      pricingConfigVersion: 1,
      pricingRuleId: "rule-1",
      pricingRuleName: "Standard Tiered",
      currencyCode: "USD",
      useGlobalDefaults: true,
      levelCount: 5,
      levels: [
        { paxIndex: 1, adultPriceMinor: 10000, childPriceMinor: 7000, updatedAt: null },
        { paxIndex: 2, adultPriceMinor: 9000, childPriceMinor: 6500, updatedAt: null },
        { paxIndex: 3, adultPriceMinor: 8000, childPriceMinor: 6000, updatedAt: null },
        { paxIndex: 4, adultPriceMinor: 7500, childPriceMinor: 5500, updatedAt: null },
        { paxIndex: 5, adultPriceMinor: 7000, childPriceMinor: 5000, updatedAt: null },
      ],
    },
    {
      serviceType: "tour",
      serviceId: "tour-2",
      tourId: "tour-2",
      title: "Private VIP Desert Safari",
      slug: "dxb-vip-safari",
      serviceCode: "DXB-VIP",
      tourUpdatedAt: "2026-12-01T10:00:00Z",
      destinationId: "dest-1",
      destinationName: "Dubai",
      pricingConfigId: "cfg-2",
      pricingConfigVersion: 1,
      pricingRuleId: "rule-2",
      pricingRuleName: "Private Levels",
      currencyCode: "USD",
      useGlobalDefaults: false,
      levelCount: 2,
      levels: [
        { paxIndex: 1, adultPriceMinor: 25000, childPriceMinor: 18000, updatedAt: null },
        { paxIndex: 3, adultPriceMinor: 19000, childPriceMinor: 14000, updatedAt: null },
      ],
    },
  ];
}

test("parseSpreadsheetClipboard handles Excel CRLF, trailing newline, tabs, and empty cells", () => {
  const grid = parseSpreadsheetClipboard("45\t50\t\t60\r\n35\t40\t45\t50\r\n");
  assert.deepEqual(grid, [
    ["45", "50", "", "60"],
    ["35", "40", "45", "50"],
  ]);
});

test("parseClipboardPriceCell parses valid prices/currencies and rejects ambiguous or invalid values", () => {
  assert.deepEqual(parseClipboardPriceCell("  "), { kind: "empty" });
  assert.deepEqual(parseClipboardPriceCell("45"), {
    kind: "valid",
    minor: 4500,
    formatted: "45.00",
  });
  assert.deepEqual(parseClipboardPriceCell("$1,250.50"), {
    kind: "valid",
    minor: 125050,
    formatted: "1250.50",
  });
  assert.deepEqual(parseClipboardPriceCell("USD 89.5"), {
    kind: "valid",
    minor: 8950,
    formatted: "89.50",
  });
  assert.deepEqual(parseClipboardPriceCell("120.00 AED"), {
    kind: "valid",
    minor: 12000,
    formatted: "120.00",
  });

  // Invalid / ambiguous formats must be rejected, never coerced to 0
  assert.equal(parseClipboardPriceCell("-10").kind, "invalid");
  assert.equal(parseClipboardPriceCell("(50.00)").kind, "invalid");
  assert.equal(parseClipboardPriceCell("1.250,50").kind, "invalid");
  assert.equal(parseClipboardPriceCell("45,50").kind, "invalid");
  assert.equal(parseClipboardPriceCell("45.123").kind, "invalid");
  assert.equal(parseClipboardPriceCell("N/A").kind, "invalid");
});

test("planMatrixPaste supports single-cell, horizontal, vertical, and rectangular Adult/Child ranges", () => {
  const model = buildBulkPriceMatrixModel(makeMatrixServices());

  // 1. Single cell
  const single = planMatrixPaste({
    rawText: "$115.50\r\n",
    model,
    anchor: { serviceId: "tour-1", paxType: "adult", paxIndex: 1 },
    currentEdits: {},
    canEdit: true,
  });
  assert.equal(single.isSingleCell, true);
  assert.equal(single.canApply, true);
  assert.equal(single.updates.length, 1);
  assert.equal(single.updates[0]?.newFormatted, "115.50");

  // 2. Five horizontal prices
  const horiz = planMatrixPaste({
    rawText: "45\t50\t55\t60\t65",
    model,
    anchor: { serviceId: "tour-1", paxType: "adult", paxIndex: 1 },
    currentEdits: {},
    canEdit: true,
  });
  assert.equal(horiz.canApply, true);
  assert.equal(horiz.updates.length, 5);
  assert.deepEqual(
    horiz.updates.map((u) => [u.paxType, u.paxIndex, u.newFormatted]),
    [
      ["adult", 1, "45.00"],
      ["adult", 2, "50.00"],
      ["adult", 3, "55.00"],
      ["adult", 4, "60.00"],
      ["adult", 5, "65.00"],
    ],
  );

  // 3. Vertical range across Adult -> Child -> Tour 2 Adult
  const vert = planMatrixPaste({
    rawText: "110\n75\n260",
    model,
    anchor: { serviceId: "tour-1", paxType: "adult", paxIndex: 1 },
    currentEdits: {},
    canEdit: true,
  });
  assert.equal(vert.canApply, true);
  assert.deepEqual(
    vert.updates.map((u) => [u.serviceId, u.paxType, u.paxIndex, u.newFormatted]),
    [
      ["tour-1", "adult", 1, "110.00"],
      ["tour-1", "child", 1, "75.00"],
      ["tour-2", "adult", 1, "260.00"],
    ],
  );

  // 4. Rectangular 2x5 Adult + Child range with an empty cell skipped safely
  const rect = planMatrixPaste({
    rawText: "45\t50\t\t60\t65\r\n35\t40\t45\t50\t55\r\n",
    model,
    anchor: { serviceId: "tour-1", paxType: "adult", paxIndex: 1 },
    currentEdits: {},
    canEdit: true,
  });
  assert.equal(rect.canApply, true);
  assert.equal(rect.emptyCount, 1);
  assert.equal(rect.updates.length, 9);
});

test("planMatrixPaste blocks unmappable levels, invalid values, and missing permissions atomically", () => {
  const model = buildBulkPriceMatrixModel(makeMatrixServices());

  // Pasting into Tour 2 (levelCount: 2 + saved paxIndex 3) succeeds for empty configured slot 2
  const emptyConfiguredPaste = planMatrixPaste({
    rawText: "240\t220\t195",
    model,
    anchor: { serviceId: "tour-2", paxType: "adult", paxIndex: 1 },
    currentEdits: {},
    canEdit: true,
  });
  assert.equal(emptyConfiguredPaste.canApply, true);
  assert.equal(emptyConfiguredPaste.updates.length, 3);
  assert.equal(emptyConfiguredPaste.updates[1]?.paxIndex, 2);
  assert.equal(emptyConfiguredPaste.updates[1]?.currentAdultMinor, null);
  assert.equal(emptyConfiguredPaste.updates[1]?.previousValueFormatted, "");

  // Pasting into Tour 2 where paxIndex 4 is NOT configured is blocked atomically
  const sparseMismatch = planMatrixPaste({
    rawText: "240\t220\t195\t180",
    model,
    anchor: { serviceId: "tour-2", paxType: "adult", paxIndex: 1 },
    currentEdits: {},
    canEdit: true,
  });
  assert.equal(sparseMismatch.canApply, false);
  assert.equal(sparseMismatch.issues.length, 1);
  assert.equal(sparseMismatch.issues[0]?.kind, "unmappable");

  // Exceeding matrix column bounds
  const outOfBounds = planMatrixPaste({
    rawText: "10\t20\t30",
    model,
    anchor: { serviceId: "tour-1", paxType: "adult", paxIndex: 4 },
    currentEdits: {},
    canEdit: true,
  });
  assert.equal(outOfBounds.canApply, false);
  assert.equal(outOfBounds.issues[0]?.kind, "unmappable");

  // Invalid text inside range blocks entire range (no partial apply)
  const invalidMixed = planMatrixPaste({
    rawText: "45\tTBD\t55",
    model,
    anchor: { serviceId: "tour-1", paxType: "adult", paxIndex: 1 },
    currentEdits: {},
    canEdit: true,
  });
  assert.equal(invalidMixed.canApply, false);
  assert.equal(invalidMixed.issues.length, 1);
  assert.equal(invalidMixed.issues[0]?.kind, "invalid_value");

  // Without edit permission
  const noPerm = planMatrixPaste({
    rawText: "45\t50",
    model,
    anchor: { serviceId: "tour-1", paxType: "adult", paxIndex: 1 },
    currentEdits: {},
    canEdit: false,
  });
  assert.equal(noPerm.canApply, false);
  assert.equal(noPerm.issues[0]?.kind, "permission_denied");
});
