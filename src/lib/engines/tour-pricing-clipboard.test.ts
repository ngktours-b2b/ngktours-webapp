import assert from "node:assert/strict";
import test from "node:test";
import {
  applyTourMatrixPasteUpdates,
  formatTourMatrixRangeForClipboard,
  planTourMatrixPaste,
  type TourMatrixLevelRow,
} from "./tour-pricing-clipboard";

function makeRows(count = 10): TourMatrixLevelRow[] {
  return Array.from({ length: count }, (_, i) => ({
    paxIndex: i + 1,
    adultMajor: i === 0 ? "120.00" : "",
    childMajor: i === 0 ? "80.00" : "",
    infantMajor: "0.00",
  }));
}

test("planTourMatrixPaste pastes 5-column Excel range into Adult pricing without touching Child", () => {
  const rows = makeRows(45);
  const plan = planTourMatrixPaste({
    rawText: "100\t95.5\t$90.00\t85\t80.25\r\n",
    rows,
    anchor: { paxType: "adult", paxIndex: 1 },
    allowChildren: true,
    allowInfants: true,
  });

  assert.equal(plan.canApply, true);
  assert.equal(plan.updates.length, 5);
  const next = applyTourMatrixPasteUpdates(rows, plan.updates);
  assert.equal(next[0]?.adultMajor, "100.00");
  assert.equal(next[1]?.adultMajor, "95.50");
  assert.equal(next[2]?.adultMajor, "90.00");
  assert.equal(next[3]?.adultMajor, "85.00");
  assert.equal(next[4]?.adultMajor, "80.25");
  // Child pricing untouched
  assert.equal(next[0]?.childMajor, "80.00");
  assert.equal(next[1]?.childMajor, "");
});

test("planTourMatrixPaste preserves blank cells without converting to zero or overwriting existing values", () => {
  const rows = makeRows(10);
  rows[1] = { paxIndex: 2, adultMajor: "110.00", childMajor: "70.00", infantMajor: "0.00" };

  const plan = planTourMatrixPaste({
    rawText: "105\t\t95",
    rows,
    anchor: { paxType: "adult", paxIndex: 1 },
    allowChildren: true,
    allowInfants: true,
  });

  assert.equal(plan.canApply, true);
  assert.equal(plan.emptyCount, 1);
  assert.equal(plan.updates.length, 2);
  const next = applyTourMatrixPasteUpdates(rows, plan.updates);
  assert.equal(next[0]?.adultMajor, "105.00");
  assert.equal(next[1]?.adultMajor, "110.00"); // preserved!
  assert.equal(next[2]?.adultMajor, "95.00");
});

test("planTourMatrixPaste handles multi-row Adult + Child paste and rejects invalid or disabled rows atomically", () => {
  const rows = makeRows(5);

  // Multi-row Adult + Child paste
  const multi = planTourMatrixPaste({
    rawText: "100\t90\r\n60\t55\r\n",
    rows,
    anchor: { paxType: "adult", paxIndex: 1 },
    allowChildren: true,
    allowInfants: true,
  });
  assert.equal(multi.canApply, true);
  assert.equal(multi.updates.length, 4);

  // Invalid text blocks entire paste atomically
  const invalid = planTourMatrixPaste({
    rawText: "100\tN/A\t80",
    rows,
    anchor: { paxType: "adult", paxIndex: 1 },
    allowChildren: true,
    allowInfants: true,
  });
  assert.equal(invalid.canApply, false);
  assert.equal(invalid.issues[0]?.kind, "invalid_value");

  // Disabled Child row blocks paste safely
  const disabledChild = planTourMatrixPaste({
    rawText: "100\n60",
    rows,
    anchor: { paxType: "adult", paxIndex: 1 },
    allowChildren: false,
    allowInfants: true,
  });
  assert.equal(disabledChild.canApply, false);
  assert.equal(disabledChild.issues[0]?.kind, "disabled_row");

  // Out-of-bounds column rejected
  const outOfBounds = planTourMatrixPaste({
    rawText: "100\t90\t80",
    rows,
    anchor: { paxType: "adult", paxIndex: 4 },
    allowChildren: true,
    allowInfants: true,
  });
  assert.equal(outOfBounds.canApply, false);
  assert.equal(outOfBounds.issues[0]?.kind, "unmappable");
});

test("formatTourMatrixRangeForClipboard produces Excel-compatible TSV preserving blank cells", () => {
  const rows = makeRows(5);
  rows[2] = { paxIndex: 3, adultMajor: "90.00", childMajor: "55.00", infantMajor: "0.00" };

  const tsv = formatTourMatrixRangeForClipboard({
    rows,
    start: { paxType: "adult", paxIndex: 1 },
    end: { paxType: "child", paxIndex: 3 },
  });

  assert.equal(tsv, "120.00\t\t90.00\n80.00\t\t55.00");
});
