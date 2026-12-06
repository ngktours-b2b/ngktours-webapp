import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  emptyMediaLibraryStats,
  mapMediaLibraryStatsPayload,
} from "@/lib/cms/media-stats";

describe("mapMediaLibraryStatsPayload", () => {
  it("returns empty stats for null/invalid payloads", () => {
    assert.deepEqual(mapMediaLibraryStatsPayload(null), emptyMediaLibraryStats());
    assert.deepEqual(mapMediaLibraryStatsPayload(undefined), emptyMediaLibraryStats());
    assert.deepEqual(mapMediaLibraryStatsPayload([]), emptyMediaLibraryStats());
  });

  it("maps database aggregation fields including counts by kind", () => {
    const stats = mapMediaLibraryStatsPayload({
      total_records: 12,
      total_bytes: 4096,
      image_count: 8,
      counts_by_kind: { image: 8, video: 2, document: 1, other: 1 },
      source: "database_metadata",
    });

    assert.equal(stats.totalRecords, 12);
    assert.equal(stats.totalBytes, 4096);
    assert.equal(stats.imageCount, 8);
    assert.deepEqual(stats.countsByKind, {
      image: 8,
      video: 2,
      document: 1,
      other: 1,
    });
    assert.equal(stats.source, "database_metadata");
  });

  it("handles empty media library aggregates", () => {
    const stats = mapMediaLibraryStatsPayload({
      total_records: 0,
      total_bytes: 0,
      image_count: 0,
      counts_by_kind: {},
    });
    assert.equal(stats.totalRecords, 0);
    assert.equal(stats.totalBytes, 0);
    assert.equal(stats.imageCount, 0);
    assert.deepEqual(stats.countsByKind, {});
  });

  it("derives imageCount from counts_by_kind when image_count is missing", () => {
    const stats = mapMediaLibraryStatsPayload({
      total_records: 3,
      total_bytes: 100,
      counts_by_kind: { image: 2, other: 1 },
    });
    assert.equal(stats.imageCount, 2);
  });

  it("clamps negative and non-numeric values", () => {
    const stats = mapMediaLibraryStatsPayload({
      total_records: -5,
      total_bytes: "nope",
      image_count: null,
      counts_by_kind: { image: -1, video: "2" },
    });
    assert.equal(stats.totalRecords, 0);
    assert.equal(stats.totalBytes, 0);
    assert.equal(stats.imageCount, 0);
    assert.equal(stats.countsByKind.image, 0);
    assert.equal(stats.countsByKind.video, 2);
  });
});
