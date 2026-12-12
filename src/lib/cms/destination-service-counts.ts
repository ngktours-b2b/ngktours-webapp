import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import {
  computeHierarchicalServiceCounts,
  type DestinationServiceCounts,
  type ServiceDestinationAssociation,
} from "@/lib/cms/destination-hierarchy";
import type { Database } from "@/types/database.types";
import type { CmsDestination } from "@/types/media";

export type DestinationServiceCountsResult = {
  /** Real database tour counts keyed by destination id (published & draft separated) */
  tourCountsByDestination: Record<string, DestinationServiceCounts>;
  /** True when the tours / tour_destinations tables could not be queried */
  toursCountUnavailable: boolean;
};

/**
 * Load real database tour associations for all destinations using two batched queries
 * (no N+1 queries) under the caller's authenticated Supabase session + RLS.
 *
 * Packages, Transfers, and Hotels are currently mock-only catalogs with no database tables
 * or destination foreign keys, so they are intentionally not fabricated here.
 */
export async function loadDestinationServiceCounts(
  supabase: SupabaseClient<Database>,
  destinations: readonly CmsDestination[],
): Promise<DestinationServiceCountsResult> {
  if (destinations.length === 0) {
    return {
      tourCountsByDestination: {},
      toursCountUnavailable: false,
    };
  }

  const [toursResult, tourDestResult] = await Promise.all([
    supabase
      .from("tours")
      .select("id, status, destination_id")
      .in("status", ["published", "draft"]),
    supabase.from("tour_destinations").select("tour_id, destination_id"),
  ]);

  if (toursResult.error || tourDestResult.error) {
    return {
      tourCountsByDestination: {},
      toursCountUnavailable: true,
    };
  }

  const destsByTourId = new Map<string, Set<string>>();
  for (const row of tourDestResult.data ?? []) {
    if (!row.tour_id || !row.destination_id) continue;
    const set = destsByTourId.get(row.tour_id) ?? new Set<string>();
    set.add(row.destination_id);
    destsByTourId.set(row.tour_id, set);
  }

  const associations: ServiceDestinationAssociation[] = [];
  for (const tour of toursResult.data ?? []) {
    const status =
      tour.status === "published"
        ? "published"
        : tour.status === "draft"
          ? "draft"
          : "archived";
    if (status === "archived") continue;

    const destSet = destsByTourId.get(tour.id) ?? new Set<string>();
    if (tour.destination_id) {
      destSet.add(tour.destination_id);
    }

    if (destSet.size > 0) {
      associations.push({
        serviceId: tour.id,
        status,
        destinationIds: Array.from(destSet),
      });
    }
  }

  return {
    tourCountsByDestination: computeHierarchicalServiceCounts(
      destinations,
      associations,
    ),
    toursCountUnavailable: false,
  };
}
