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

/**
 * Shared branding logo renderer with sm/md/lg/free height presets.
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
  // Built-in /brand/* assets may be inverted on dark/overlay chrome; custom uploads keep colors.
  const isDefaultAsset = src.trim().startsWith("/brand/");

  return (
    <Image
      src={brandingLogoSrc(branding, src)}
      alt={branding.brandName}
      width={width}
      height={height}
      priority={priority}
      unoptimized
      data-default-logo={isDefaultAsset ? "true" : "false"}
      className={`w-auto object-contain object-left ${className}`.trim()}
      style={{
        height: `${height}px`,
        maxHeight: `${height}px`,
        maxWidth: `${maxWidthPx}px`,
        width: "auto",
      }}
    />
  );
}
