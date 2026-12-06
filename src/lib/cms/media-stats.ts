import { MEDIA_KINDS, type MediaKind, type MediaLibraryStats } from "@/types/media";

const EMPTY_STATS: MediaLibraryStats = {
  totalRecords: 0,
  totalBytes: 0,
  imageCount: 0,
  countsByKind: {},
  source: "database_metadata",
};

function asNonNegativeInt(value: unknown): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.floor(n);
}

function parseCountsByKind(raw: unknown): Partial<Record<MediaKind, number>> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out: Partial<Record<MediaKind, number>> = {};
  for (const kind of MEDIA_KINDS) {
    if (kind in raw) {
      out[kind] = asNonNegativeInt((raw as Record<string, unknown>)[kind]);
    }
  }
  return out;
}

/** Maps `admin_get_cms_media_library_stats` JSON (or empty) into UI stats. */
export function mapMediaLibraryStatsPayload(payload: unknown): MediaLibraryStats {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return { ...EMPTY_STATS };
  }

  const row = payload as Record<string, unknown>;
  const countsByKind = parseCountsByKind(row.counts_by_kind);
  const imageCount =
    row.image_count !== undefined && row.image_count !== null
      ? asNonNegativeInt(row.image_count)
      : (countsByKind.image ?? 0);

  return {
    totalRecords: asNonNegativeInt(row.total_records),
    totalBytes: asNonNegativeInt(row.total_bytes),
    imageCount,
    countsByKind,
    source: "database_metadata",
  };
}

export function emptyMediaLibraryStats(): MediaLibraryStats {
  return { ...EMPTY_STATS };
}
