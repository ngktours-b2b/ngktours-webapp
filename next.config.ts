import type { NextConfig } from "next";

/**
 * Non-CSP security headers remain in next.config so static assets that skip
 * `src/proxy.ts` still receive them.
 *
 * Content-Security-Policy is set per-request in `src/proxy.ts` with a fresh
 * cryptographic nonce (required for Next.js script nonce stamping). A static
 * CSP here would either reintroduce `unsafe-inline`/`unsafe-eval` or conflict
 * with the nonce-based policy by emitting a second CSP header.
 */
const securityHeaders = [
  {
    key: "Strict-Transport-Security",
    value: "max-age=63072000; includeSubDomains; preload",
  },
  {
    key: "X-Frame-Options",
    value: "DENY",
  },
  {
    key: "X-Content-Type-Options",
    value: "nosniff",
  },
  {
    key: "Referrer-Policy",
    value: "strict-origin-when-cross-origin",
  },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=()",
  },
];

function buildSupabaseImageRemotePattern():
  | { protocol: "https"; hostname: string; pathname: string }
  | null {
  const raw = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  if (!raw) return null;
  try {
    const hostname = new URL(raw).hostname;
    if (!hostname) return null;
    return {
      protocol: "https",
      hostname,
      pathname: "/storage/v1/object/public/**",
    };
  } catch {
    return null;
  }
}

const supabaseImageRemotePattern = buildSupabaseImageRemotePattern();

function buildR2ImageRemotePatterns(): Array<{
  protocol: "https";
  hostname: string;
  pathname: string;
}> {
  const patterns: Array<{ protocol: "https"; hostname: string; pathname: string }> = [
    // Cloudflare R2 public bucket hostnames (pub-*.r2.dev) even when R2_PUBLIC_URL is unset locally.
    { protocol: "https", hostname: "*.r2.dev", pathname: "/**" },
  ];

  const raw = process.env.R2_PUBLIC_URL?.trim();
  if (raw) {
    try {
      const hostname = new URL(raw).hostname;
      if (hostname) {
        patterns.push({
          protocol: "https",
          hostname,
          pathname: "/**",
        });
      }
    } catch {
      // ignore invalid R2_PUBLIC_URL
    }
  }

  return patterns;
}

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  experimental: {
    agentUpgrade: "security",
  },
  images: {
    remotePatterns: [
      ...(supabaseImageRemotePattern ? [supabaseImageRemotePattern] : []),
      ...buildR2ImageRemotePatterns(),
    ],
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: securityHeaders,
      },
    ];
  },
};

export default nextConfig;
