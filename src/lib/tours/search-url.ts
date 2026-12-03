import { productSearchHref } from "@/lib/tours/paths";
import type { ProductKind, TourSearchParams } from "@/types/tours";

export function buildToursSearchHref(params: {
  destination?: string;
  date?: string;
  adults?: number;
  children?: number;
  duration?: string;
  type?: string;
  kind?: ProductKind;
}): string {
  const q = new URLSearchParams();
  if (params.destination) q.set("destination", params.destination);
  if (params.date) q.set("date", params.date);
  if (params.adults != null) q.set("adults", String(params.adults));
  if (params.children != null && params.children > 0) q.set("children", String(params.children));
  if (params.duration) q.set("duration", params.duration);
  if (params.type) q.set("type", params.type);
  const qs = q.toString();
  return productSearchHref(params.kind ?? "tour", qs || undefined);
}

export function parseToursSearchParams(
  sp: Record<string, string | string[] | undefined>,
): TourSearchParams {
  const get = (key: string) => {
    const v = sp[key];
    return Array.isArray(v) ? v[0] : v;
  };
  const adults = Number(get("adults") || "1");
  const children = Number(get("children") || "0");
  return {
    destination: get("destination") || undefined,
    date: get("date") || undefined,
    adults: Number.isFinite(adults) && adults > 0 ? adults : 1,
    children: Number.isFinite(children) && children >= 0 ? children : 0,
    duration: get("duration") || undefined,
    type: get("type") || undefined,
    name: get("name") || undefined,
    sort: (get("sort") as TourSearchParams["sort"]) || undefined,
  };
}

/** Format YYYY-MM-DD → DD-MM-YYYY for display matching templates */
export function toDisplayDate(iso: string): string {
  if (!iso) return "";
  const [y, m, d] = iso.split("-");
  if (!y || !m || !d) return iso;
  return `${d}-${m}-${y}`;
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
