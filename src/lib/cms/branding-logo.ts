import type { BrandingLogoSize, BrandingSettings } from "@/types/branding";

const PRESET_HEIGHT_PX: Record<Exclude<BrandingLogoSize, "free">, number> = {
  sm: 24,
  md: 36,
  lg: 52,
};

export const BRANDING_LOGO_SIZE_OPTIONS: ReadonlyArray<{
  value: BrandingLogoSize;
  label: string;
  hint: string;
}> = [
  { value: "sm", label: "Small", hint: "24px tall" },
  { value: "md", label: "Medium", hint: "36px tall" },
  { value: "lg", label: "Large", hint: "52px tall" },
  { value: "free", label: "Free size", hint: "Custom height" },
];

export function resolveBrandingLogoHeightPx(
  size: BrandingLogoSize,
  freeHeightPx: number | null | undefined,
): number {
  if (size === "free") {
    const custom = freeHeightPx ?? PRESET_HEIGHT_PX.md;
    return Math.min(120, Math.max(16, Math.round(custom)));
  }
  return PRESET_HEIGHT_PX[size];
}

/** Bust CDN/browser image cache after branding saves. */
export function brandingAssetUrl(path: string, updatedAt: string | null | undefined): string {
  const trimmed = path.trim();
  if (!trimmed || !updatedAt) return trimmed;
  const sep = trimmed.includes("?") ? "&" : "?";
  return `${trimmed}${sep}v=${encodeURIComponent(updatedAt)}`;
}

export function brandingLogoSrc(
  branding: Pick<BrandingSettings, "updatedAt">,
  path: string,
): string {
  return brandingAssetUrl(path, branding.updatedAt);
}
