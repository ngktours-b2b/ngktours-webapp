export const HOTELS_BASE = "/NGK-hotels" as const;

export function hotelDetailHref(slug: string, query?: string): string {
  const base = `${HOTELS_BASE}/${slug}`;
  return query ? `${base}?${query}` : base;
}

export function hotelSearchHref(qs?: string): string {
  const base = `${HOTELS_BASE}/search`;
  return qs ? `${base}?${qs}` : base;
}

export function hotelBookingHref(sessionId: string): string {
  return `${HOTELS_BASE}/booking/${sessionId}`;
}

export function hotelInvoiceHref(code: string): string {
  return `/invoice/NGK-hotels/${code}`;
}
