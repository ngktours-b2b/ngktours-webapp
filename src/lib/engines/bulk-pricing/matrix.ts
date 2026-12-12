import type { BulkEditablePriceLevel, BulkEditableServiceRow } from "@/types/bulk-pricing";

export interface MatrixLevelColumn {
  paxIndex: number;
}

export interface TourMatrixSection {
  service: BulkEditableServiceRow;
  levelsByPax: Map<number, BulkEditablePriceLevel>;
  configuredPaxIndexes: Set<number>;
  configuredPaxCount: number;
}

export interface BulkPriceMatrixModel {
  columns: MatrixLevelColumn[];
  sections: TourMatrixSection[];
}

/**
 * Builds the spreadsheet matrix model dynamically from the filtered/selected
 * services and their configured passenger pricing structure (`1..levelCount`),
 * preserving any existing saved levels without inventing placeholder prices.
 */
export function buildBulkPriceMatrixModel(
  services: BulkEditableServiceRow[],
): BulkPriceMatrixModel {
  const paxSet = new Set<number>();
  const sections: TourMatrixSection[] = services.map((service) => {
    const levelsByPax = new Map<number, BulkEditablePriceLevel>();
    const configuredPaxIndexes = new Set<number>();

    const maxConfigured = Number.isFinite(service.levelCount)
      ? Math.max(0, Math.floor(service.levelCount))
      : 0;
    for (let pax = 1; pax <= maxConfigured; pax += 1) {
      configuredPaxIndexes.add(pax);
      paxSet.add(pax);
    }

    for (const lvl of service.levels) {
      levelsByPax.set(lvl.paxIndex, lvl);
      configuredPaxIndexes.add(lvl.paxIndex);
      paxSet.add(lvl.paxIndex);
    }

    return {
      service,
      levelsByPax,
      configuredPaxIndexes,
      configuredPaxCount: configuredPaxIndexes.size,
    };
  });

  const columns: MatrixLevelColumn[] = Array.from(paxSet)
    .sort((a, b) => a - b)
    .map((paxIndex) => ({ paxIndex }));

  return { columns, sections };
}
