/**
 * Content Security Policy builder for NGK Tours.
 *
 * Production script authorization is nonce-based (`script-src` + `strict-dynamic`).
 * Nonces must be generated per request in `src/proxy.ts` and never reused.
 *
 * `style-src` keeps `'unsafe-inline'` because many UI surfaces use React
 * `style={{...}}` attributes (progress bars, parallax, CSS variables, etc.).
 * A style nonce would cause modern browsers to ignore `'unsafe-inline'` and
 * break those styles.
 */

export type CspBuildOptions = {
  nonce: string;
  isDev: boolean;
  supabaseUrl?: string | null;
  r2PublicUrl?: string | null;
  r2Endpoint?: string | null;
  r2AccountId?: string | null;
};

export type ParsedCsp = {
  raw: string;
  directives: Map<string, string[]>;
};

function safeOrigin(raw: string | null | undefined): string | null {
  const value = raw?.trim();
  if (!value) return null;
  try {
    const origin = new URL(value).origin;
    return origin || null;
  } catch {
    return null;
  }
}

function uniqueOrigins(values: Array<string | null | undefined>): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const value of values) {
    if (!value || seen.has(value)) continue;
    seen.add(value);
    out.push(value);
  }
  return out;
}

/**
 * Cryptographically strong, per-request nonce (128 bits, base64).
 * Compatible with Edge (`crypto.getRandomValues`) and Node tests (`Buffer`).
 */
export function createCspNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  if (typeof Buffer !== "undefined") {
    return Buffer.from(bytes).toString("base64");
  }
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary);
}

export function resolveCspMediaOrigins(options: {
  r2PublicUrl?: string | null;
  r2Endpoint?: string | null;
  r2AccountId?: string | null;
}): string[] {
  const accountId = options.r2AccountId?.trim();
  const endpointFallback = accountId
    ? `https://${accountId}.r2.cloudflarestorage.com`
    : null;

  return uniqueOrigins([
    safeOrigin(options.r2PublicUrl),
    safeOrigin(options.r2Endpoint),
    safeOrigin(endpointFallback),
    // Public R2.dev hostnames used when a custom media domain is not configured.
    "https://*.r2.dev",
  ]);
}

export function resolveCspConnectOrigins(options: {
  supabaseUrl?: string | null;
  r2PublicUrl?: string | null;
  r2Endpoint?: string | null;
  r2AccountId?: string | null;
}): string[] {
  const supabaseOrigin = safeOrigin(options.supabaseUrl);
  const mediaOrigins = resolveCspMediaOrigins(options);

  return uniqueOrigins([
    "'self'",
    supabaseOrigin,
    // Browser Supabase client Auth/API (+ realtime websocket when used).
    "https://*.supabase.co",
    "wss://*.supabase.co",
    ...mediaOrigins,
    // Browser → R2 presigned PUT uploads (CMS media gallery / branding).
    "https://*.r2.cloudflarestorage.com",
  ]);
}

/**
 * Build the full CSP header value.
 * Pass a fresh `nonce` from `createCspNonce()` on every request.
 */
export function buildContentSecurityPolicy(options: CspBuildOptions): string {
  const { nonce, isDev } = options;
  const mediaOrigins = resolveCspMediaOrigins(options);
  const connectSrc = resolveCspConnectOrigins(options);

  const scriptSrc = [
    "'self'",
    `'nonce-${nonce}'`,
    "'strict-dynamic'",
    // React/Next.js development tooling uses eval for stack reconstruction.
    ...(isDev ? ["'unsafe-eval'"] : []),
  ];

  const styleSrc = [
    "'self'",
    // Required for React inline styles; do not pair with a style nonce
    // (browsers ignore unsafe-inline when a style nonce is present).
    "'unsafe-inline'",
    // Material Symbols stylesheet (next/font covers Inter + IBM Plex Arabic).
    "https://fonts.googleapis.com",
  ];

  const imgSrc = ["'self'", "data:", "blob:", ...mediaOrigins];
  const mediaSrc = ["'self'", "data:", "blob:", ...mediaOrigins];
  const fontSrc = [
    "'self'",
    "data:",
    // Material Symbols glyph files.
    "https://fonts.gstatic.com",
  ];

  const frameSrc = [
    "'self'",
    // Tour gallery YouTube embeds (mock catalog + product detail).
    "https://www.youtube.com",
    "https://www.youtube-nocookie.com",
    // Hotel detail Google Maps embed.
    "https://www.google.com",
    "https://maps.google.com",
  ];

  const directives: Array<[string, string[]]> = [
    ["default-src", ["'self'"]],
    ["script-src", scriptSrc],
    ["style-src", styleSrc],
    ["img-src", imgSrc],
    ["font-src", fontSrc],
    ["connect-src", connectSrc],
    ["media-src", mediaSrc],
    ["frame-src", frameSrc],
    ["worker-src", ["'self'", "blob:"]],
    ["object-src", ["'none'"]],
    ["base-uri", ["'self'"]],
    ["form-action", ["'self'"]],
    ["frame-ancestors", ["'none'"]],
  ];

  // Local http://localhost would be forced to https and break `next start`/`next dev`.
  if (!isDev) {
    directives.push(["upgrade-insecure-requests", []]);
  }

  return directives
    .map(([name, values]) => (values.length > 0 ? `${name} ${values.join(" ")}` : name))
    .join("; ");
}

export function parseContentSecurityPolicy(headerValue: string): ParsedCsp {
  const directives = new Map<string, string[]>();
  const parts = headerValue
    .split(";")
    .map((part) => part.trim())
    .filter(Boolean);

  for (const part of parts) {
    const [name, ...rest] = part.split(/\s+/);
    if (!name) continue;
    directives.set(name.toLowerCase(), rest);
  }

  return { raw: headerValue, directives };
}

export function getCspDirectiveValues(
  headerValue: string,
  directive: string,
): string[] {
  return parseContentSecurityPolicy(headerValue).directives.get(directive.toLowerCase()) ?? [];
}

export function cspHasSource(
  headerValue: string,
  directive: string,
  source: string,
): boolean {
  return getCspDirectiveValues(headerValue, directive).includes(source);
}

export function extractCspNonce(headerValue: string): string | null {
  const scriptSrc = getCspDirectiveValues(headerValue, "script-src");
  for (const value of scriptSrc) {
    const match = /^'nonce-([^']+)'$/.exec(value);
    if (match?.[1]) return match[1];
  }
  return null;
}
