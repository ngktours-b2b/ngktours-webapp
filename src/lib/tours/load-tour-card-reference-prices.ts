import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database.types";
import {
  parseTourCardReferencePriceItems,
  type TourCardReferencePriceOk,
  type TourCardReferencePriceResult,
} from "@/lib/tours/card-reference-price";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function todayUtcIsoDate(now = new Date()): string {
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, "0");
  const d = String(now.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * Auth-gated batch load of tour card reference unit prices.
 * Caller must already verify `canViewStorefrontPrices` / MFA as appropriate;
 * the RPC also enforces MFA + eligible storefront buyer.
 */
export async function loadTourCardReferencePrices(
  supabase: SupabaseClient<Database>,
  tourIds: readonly string[],
  serviceDate: string = todayUtcIsoDate(),
): Promise<Map<string, TourCardReferencePriceResult>> {
  const unique = [
    ...new Set(
      tourIds.filter((id) => typeof id === "string" && UUID_RE.test(id)),
    ),
  ];
  const result = new Map<string, TourCardReferencePriceResult>();
  if (unique.length === 0) return result;

  // Chunk to RPC max 100
  for (let i = 0; i < unique.length; i += 100) {
    const chunk = unique.slice(i, i + 100);
    const { data, error } = await supabase.rpc(
      "storefront_list_tour_card_reference_prices",
      {
        p_tour_ids: chunk,
        p_service_date: serviceDate,
      },
    );
    if (error || data == null) {
      for (const tourId of chunk) {
        result.set(tourId, { ok: false, tourId, code: "invalid_response" });
      }
      continue;
    }
    const parsed = parseTourCardReferencePriceItems(data);
    const seen = new Set<string>();
    for (const item of parsed) {
      result.set(item.tourId, item);
      seen.add(item.tourId);
    }
    for (const tourId of chunk) {
      if (!seen.has(tourId)) {
        result.set(tourId, { ok: false, tourId, code: "invalid_response" });
      }
    }
  }

  return result;
}

export function pricedMajorByTourId(
  map: Map<string, TourCardReferencePriceResult>,
): Map<string, TourCardReferencePriceOk> {
  const out = new Map<string, TourCardReferencePriceOk>();
  for (const [id, item] of map) {
    if (item.ok) out.set(id, item);
  }
  return out;
}
