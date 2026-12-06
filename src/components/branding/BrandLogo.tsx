import Image from "next/image";
import {
  brandingLogoSrc,
  resolveBrandingLogoHeightPx,
} from "@/lib/cms/branding-logo";
import type { BrandingLogoSize, BrandingSettings } from "@/types/branding";

type BrandLogoProps = {
  branding: Pick<BrandingSettings, "brandName" | "updatedAt">;
  src: string;
  size: BrandingLogoSize;
  freeHeightPx?: number | null;
  className?: string;
  priority?: boolean;
  /** Max width cap so wide wordmarks do not overflow chrome. */
  maxWidthPx?: number;
};

function isRemoteHttpUrl(path: string): boolean {
  return /^https?:\/\//i.test(path.trim());
}

/**
 * Shared branding logo renderer with sm/md/lg/free height presets.
 * Remote R2/https URLs use a plain <img> so they render even when
 * R2_PUBLIC_URL is not present in next.config remotePatterns (e.g. local .env).
 */
export function BrandLogo({
  branding,
  src,
  size,
  freeHeightPx = null,
  className = "",
  priority = false,
  maxWidthPx = 220,
}: BrandLogoProps) {
  const height = resolveBrandingLogoHeightPx(size, freeHeightPx);
  const width = Math.round(height * 4);
  const resolvedSrc = brandingLogoSrc(branding, src);
  // Built-in /brand/* assets may be inverted on dark/overlay chrome; custom uploads keep colors.
  const isDefaultAsset = src.trim().startsWith("/brand/");
  const imageClassName = `w-auto object-contain object-left ${className}`.trim();
  const imageStyle = {
    height: `${height}px`,
    maxHeight: `${height}px`,
    maxWidth: `${maxWidthPx}px`,
    width: "auto",
  } as const;

  if (isRemoteHttpUrl(resolvedSrc)) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- remote branding URLs must not depend on next/image remotePatterns
      <img
        src={resolvedSrc}
        alt={branding.brandName}
        width={width}
        height={height}
        data-default-logo="false"
        className={imageClassName}
        style={imageStyle}
        decoding="async"
        fetchPriority={priority ? "high" : "auto"}
      />
    );
  }

  return (
    <Image
      src={resolvedSrc}
      alt={branding.brandName}
      width={width}
      height={height}
      priority={priority}
      unoptimized
      data-default-logo={isDefaultAsset ? "true" : "false"}
      className={imageClassName}
      style={imageStyle}
    />
  );
}
