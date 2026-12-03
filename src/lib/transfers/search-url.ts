import { transferSearchHref } from "@/lib/transfers/paths";
import type { TransferSearchParams } from "@/types/transfers";

export function buildTransfersSearchHref(params: {
  pickup?: string;
  dropoff?: string;
  date?: string;
  time?: string;
  passengers?: number;
}): string {
  const q = new URLSearchParams();
  if (params.pickup) q.set("pickup", params.pickup);
  if (params.dropoff) q.set("dropoff", params.dropoff);
  if (params.date) q.set("date", params.date);
  if (params.time) q.set("time", params.time);
  if (params.passengers != null) q.set("passengers", String(params.passengers));
  const qs = q.toString();
  return transferSearchHref(qs || undefined);
}

export function parseTransfersSearchParams(
  sp: Record<string, string | string[] | undefined>,
): TransferSearchParams {
  const get = (key: string) => {
    const v = sp[key];
    return Array.isArray(v) ? v[0] : v;
  };
  const passengers = Number(get("passengers") || "2");
  const carTypesRaw = get("carTypes");

  return {
    pickup: get("pickup") || undefined,
    dropoff: get("dropoff") || undefined,
    date: get("date") || undefined,
    time: get("time") || undefined,
    passengers: Number.isFinite(passengers) && passengers > 0 ? passengers : 2,
    name: get("name") || undefined,
    carTypes: carTypesRaw ? (carTypesRaw.split(",") as TransferSearchParams["carTypes"]) : undefined,
    minPassengers: get("minPassengers") ? Number(get("minPassengers")) : undefined,
    sort: (get("sort") as TransferSearchParams["sort"]) || undefined,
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
