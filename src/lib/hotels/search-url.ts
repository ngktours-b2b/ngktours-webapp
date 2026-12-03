import { hotelSearchHref } from "@/lib/hotels/paths";
import type { HotelSearchParams } from "@/types/hotels";

export function buildHotelsSearchHref(params: {
  destination?: string;
  checkIn?: string;
  checkOut?: string;
  adults?: number;
  children?: number;
  rooms?: number;
  nationality?: string;
}): string {
  const q = new URLSearchParams();
  if (params.destination) q.set("destination", params.destination);
  if (params.checkIn) q.set("checkIn", params.checkIn);
  if (params.checkOut) q.set("checkOut", params.checkOut);
  if (params.adults != null) q.set("adults", String(params.adults));
  if (params.children != null && params.children > 0) q.set("children", String(params.children));
  if (params.rooms != null) q.set("rooms", String(params.rooms));
  if (params.nationality) q.set("nationality", params.nationality);
  const qs = q.toString();
  return hotelSearchHref(qs || undefined);
}

export function parseHotelsSearchParams(
  sp: Record<string, string | string[] | undefined>,
): HotelSearchParams {
  const get = (key: string) => {
    const v = sp[key];
    return Array.isArray(v) ? v[0] : v;
  };
  const adults = Number(get("adults") || "2");
  const children = Number(get("children") || "0");
  const rooms = Number(get("rooms") || "1");
  const starsRaw = get("stars");
  const typesRaw = get("types");
  const amenitiesRaw = get("amenities");

  return {
    destination: get("destination") || undefined,
    checkIn: get("checkIn") || undefined,
    checkOut: get("checkOut") || undefined,
    adults: Number.isFinite(adults) && adults > 0 ? adults : 2,
    children: Number.isFinite(children) && children >= 0 ? children : 0,
    rooms: Number.isFinite(rooms) && rooms > 0 ? rooms : 1,
    nationality: get("nationality") || undefined,
    name: get("name") || undefined,
    minPrice: get("minPrice") ? Number(get("minPrice")) : undefined,
    maxPrice: get("maxPrice") ? Number(get("maxPrice")) : undefined,
    stars: starsRaw
      ? starsRaw
          .split(",")
          .map(Number)
          .filter((n) => Number.isFinite(n))
      : undefined,
    types: typesRaw ? (typesRaw.split(",") as HotelSearchParams["types"]) : undefined,
    amenities: amenitiesRaw ? amenitiesRaw.split(",") : undefined,
    sort: (get("sort") as HotelSearchParams["sort"]) || undefined,
  };
}

export function formatLongDate(iso: string): string {
  if (!iso) return "";
  const dt = new Date(`${iso}T12:00:00`);
  if (Number.isNaN(dt.getTime())) return iso;
  return dt.toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}
