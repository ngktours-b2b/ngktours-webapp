import { transfersCatalog } from "@/data/mock/transfers";
import type { TransferSearchParams, TransferVehicle } from "@/types/transfers";

export function findTransferBySlugOrId(slugOrId: string): TransferVehicle | null {
  const key = slugOrId.toLowerCase();
  return (
    transfersCatalog.find(
      (v) =>
        v.slug.toLowerCase() === key ||
        v.id.toLowerCase() === key ||
        v.aliases?.some((a) => a.toLowerCase() === key),
    ) ?? null
  );
}

/** Soft location match: "Dubai International Airport (DXB)" should match vehicle location "Dubai". */
function locationMatches(query: string, vehicleLocation: string): boolean {
  const q = query.toLowerCase().trim();
  const loc = vehicleLocation.toLowerCase().trim();
  if (!q || !loc) return true;
  if (loc.includes(q) || q.includes(loc)) return true;

  const stop = new Set([
    "international",
    "airport",
    "the",
    "and",
    "to",
    "from",
    "city",
    "or",
  ]);
  const tokens = q
    .replace(/[()]/g, " ")
    .split(/[\s,/|-]+/)
    .map((t) => t.trim())
    .filter((t) => t.length > 2 && !stop.has(t));

  return tokens.some((t) => loc.includes(t) || t.includes(loc));
}

export function filterTransfers(params: TransferSearchParams): TransferVehicle[] {
  let list = [...transfersCatalog];

  // Route locations soft-filter when possible; never empty the catalog solely on airport names.
  if (params.pickup) {
    const matched = list.filter((v) => locationMatches(params.pickup!, v.location));
    if (matched.length) list = matched;
  }

  if (params.name) {
    const q = params.name.toLowerCase();
    list = list.filter(
      (v) =>
        v.title.toLowerCase().includes(q) ||
        v.brand.toLowerCase().includes(q) ||
        v.model.toLowerCase().includes(q) ||
        v.carType.toLowerCase().includes(q),
    );
  }

  if (params.carTypes?.length) {
    list = list.filter((v) => params.carTypes!.includes(v.carType));
  }

  // Capacity: honor explicit filter, else search party size.
  const minPax = params.minPassengers ?? params.passengers;
  if (minPax != null && minPax > 0) {
    list = list.filter((v) => v.passengers >= minPax);
  }

  switch (params.sort) {
    case "price_asc":
      list.sort((a, b) => a.price - b.price);
      break;
    case "price_desc":
      list.sort((a, b) => b.price - a.price);
      break;
    case "rating_desc":
      list.sort((a, b) => b.rating - a.rating);
      break;
    case "passengers_desc":
      list.sort((a, b) => b.passengers - a.passengers);
      break;
    default:
      list.sort((a, b) => Number(b.featured) - Number(a.featured) || a.price - b.price);
  }

  return list;
}
