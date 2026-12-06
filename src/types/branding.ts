/** Display size preset for branding logos. */
export type BrandingLogoSize = "sm" | "md" | "lg" | "free";

/** Resolved branding used by storefront + CMS chrome. */
export type BrandingSettings = {
  brandName: string;
  brandTagline: string;
  brandDomain: string;
  siteUrl: string;
  /** Solid header (scrolled / light background). */
  logoHeaderPath: string;
  logoHeaderSize: BrandingLogoSize;
  logoHeaderFreeHeightPx: number | null;
  /** Transparent overlay header (hero pages before scroll). Prefer light artwork. */
  logoHeaderOverlayPath: string;
  logoHeaderOverlaySize: BrandingLogoSize;
  logoHeaderOverlayFreeHeightPx: number | null;
  logoFooterPath: string;
  logoFooterSize: BrandingLogoSize;
  logoFooterFreeHeightPx: number | null;
  logoCmsPath: string;
  logoCmsSize: BrandingLogoSize;
  logoCmsFreeHeightPx: number | null;
  logoMarkPath: string;
  logoMarkSize: BrandingLogoSize;
  logoMarkFreeHeightPx: number | null;
  faviconPath: string;
  supportEmail: string;
  supportPhone: string;
  supportAddress: string;
  socialFacebookUrl: string;
  socialInstagramUrl: string;
  socialTwitterUrl: string;
  socialYoutubeUrl: string;
  socialLinkedinUrl: string;
  copyrightText: string;
  updatedAt: string | null;
};

export type BrandingLogoSlot =
  | "logo_header_path"
  | "logo_header_overlay_path"
  | "logo_footer_path"
  | "logo_cms_path"
  | "logo_mark_path"
  | "favicon_path";

export const BRANDING_LOGO_SLOTS: readonly BrandingLogoSlot[] = [
  "logo_header_path",
  "logo_header_overlay_path",
  "logo_footer_path",
  "logo_cms_path",
  "logo_mark_path",
  "favicon_path",
] as const;

export const BRANDING_LOGO_SIZES: readonly BrandingLogoSize[] = [
  "sm",
  "md",
  "lg",
  "free",
] as const;

export function isBrandingLogoSize(value: string): value is BrandingLogoSize {
  return (BRANDING_LOGO_SIZES as readonly string[]).includes(value);
}
