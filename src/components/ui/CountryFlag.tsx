"use client";

import { useState } from "react";
import { getCountryFlagSrc } from "@/lib/global-items/countries/helpers";

type CountryFlagProps = {
  /** ISO 3166-1 alpha-2 code (used for alt fallback & deterministic badge). */
  codeAlpha2: string;
  /** Optional explicit flag_asset key from cms_global_countries. */
  flagAsset?: string | null;
  /** Accessible label; omit or leave empty when adjacent country name already labels it. */
  alt?: string;
  /** Consistent rectangular 4:3 dimensions. */
  size?: "sm" | "md";
  className?: string;
};

const SIZE_DIMENSIONS: Record<"sm" | "md", { width: number; height: number; cls: string }> = {
  sm: { width: 16, height: 12, cls: "h-[12px] w-[16px]" },
  md: { width: 20, height: 15, cls: "h-[15px] w-[20px]" },
};

/**
 * Standardized rectangular 4:3 SVG country flag with subtle rounded corners.
 * Never uses emoji flags; falls back cleanly to a neutral code badge if the
 * SVG asset is unavailable.
 */
export function CountryFlag({
  codeAlpha2,
  flagAsset,
  alt = "",
  size = "sm",
  className = "",
}: CountryFlagProps) {
  const src = getCountryFlagSrc({ codeAlpha2, flagAsset: flagAsset ?? null });
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const showFallback = !src || failedSrc === src;
  const codeLabel = codeAlpha2.trim().toUpperCase().slice(0, 2) || "--";
  const dims = SIZE_DIMENSIONS[size];
  const boxStyle = {
    width: `${dims.width}px`,
    height: `${dims.height}px`,
    minWidth: `${dims.width}px`,
    minHeight: `${dims.height}px`,
    borderRadius: "4px",
  };

  if (showFallback) {
    return (
      <span
        aria-hidden={alt ? undefined : true}
        aria-label={alt || undefined}
        style={boxStyle}
        className={`inline-flex shrink-0 items-center justify-center overflow-hidden rounded-[4px] bg-slate-100 text-[8px] font-semibold leading-none tracking-tight text-slate-500 ring-1 ring-inset ring-slate-300/70 select-none ${dims.cls} ${className}`}
      >
        {codeLabel}
      </span>
    );
  }

  return (
    <span
      style={boxStyle}
      className={`inline-flex shrink-0 overflow-hidden rounded-[4px] bg-slate-100 ring-1 ring-inset ring-black/8 ${dims.cls} ${className}`}
    >
      {/* Same-origin static SVG under /flags/4x3/*.svg — keeps aspect ratio & avoids next/image SVG overhead */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt={alt}
        width={dims.width}
        height={dims.height}
        loading="lazy"
        decoding="async"
        onError={() => setFailedSrc(src)}
        style={{
          width: `${dims.width}px`,
          height: `${dims.height}px`,
          maxWidth: `${dims.width}px`,
          maxHeight: `${dims.height}px`,
          display: "block",
          objectFit: "cover",
          filter: "saturate(0.86) contrast(0.94)",
        }}
        className="block h-full w-full object-cover opacity-90"
      />
    </span>
  );
}
