export const TRANSFERS_BASE = "/transfers" as const;

export function transferDetailHref(slug: string, query?: string): string {
  const base = `${TRANSFERS_BASE}/${slug}`;
  return query ? `${base}?${query}` : base;
}

export function transferSearchHref(qs?: string): string {
  const base = `${TRANSFERS_BASE}/search`;
  return qs ? `${base}?${qs}` : base;
}

export function transferBookingHref(sessionId: string): string {
  return `${TRANSFERS_BASE}/booking/${sessionId}`;
}

export function transferInvoiceHref(code: string): string {
  return `/invoice/transfers/${code}`;
}
