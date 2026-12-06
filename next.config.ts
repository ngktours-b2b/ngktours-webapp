import type { NextConfig } from "next";

function buildContentSecurityPolicy(): string {
  const supabaseOrigin = (() => {
    const raw = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
    if (!raw) return "";
    try {
      return new URL(raw).origin;
    } catch {
      return "";
    }
  })();

  const r2PublicOrigin = (() => {
    const raw = process.env.R2_PUBLIC_URL?.trim();
    if (!raw) return "";
    try {
      return new URL(raw).origin;
    } catch {
      return "";
    }
  })();

  const r2EndpointOrigin = (() => {
    const raw =
      process.env.R2_ENDPOINT?.trim() ||
      (process.env.R2_ACCOUNT_ID?.trim()
        ? `https://${process.env.R2_ACCOUNT_ID.trim()}.r2.cloudflarestorage.com`
        : "");
    if (!raw) return "";
    try {
      return new URL(raw).origin;
    } catch {
      return "";
    }
  })();

  const connectSrc = [
    "'self'",
    "https://*.supabase.co",
    "wss://*.supabase.co",
    supabaseOrigin,
    r2PublicOrigin,
    r2EndpointOrigin,
    "https://*.r2.cloudflarestorage.com",
  ]
    .filter(Boolean)
    .join(" ");

  return [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com data:",
    "img-src 'self' data: blob: https:",
    `connect-src ${connectSrc}`,
    "frame-src 'self' https://www.youtube.com https://www.youtube-nocookie.com https://player.vimeo.com",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
}

const securityHeaders = [
  {
    key: "Content-Security-Policy",
    value: buildContentSecurityPolicy(),
  },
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
