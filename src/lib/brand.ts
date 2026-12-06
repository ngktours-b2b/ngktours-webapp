import type { BrandingSettings } from "@/types/branding";

/** Canonical company branding defaults — used when CMS DB settings are unavailable. */
export const BRAND_NAME = "NGK Tours";
export const BRAND_DOMAIN = "ngktours.com";
export const BRAND_SITE_URL = `https://${BRAND_DOMAIN}`;
export const BRAND_TAGLINE =
  "Book flights, hotels, tours, cars, cruises, and more with NGK Tours — your trusted travel partner.";

/** SVG wordmarks — use inverted on dark backgrounds. */
export const BRAND_LOGO = "/brand/logo.svg";
export const BRAND_LOGO_INVERTED = "/brand/logo-inverted.svg";
export const BRAND_MARK = "/brand/mark.svg";

export const DEFAULT_BRANDING: BrandingSettings = {
  brandName: BRAND_NAME,
  brandTagline: BRAND_TAGLINE,
  brandDomain: BRAND_DOMAIN,
  siteUrl: BRAND_SITE_URL,
  logoHeaderPath: BRAND_LOGO,
  logoHeaderSize: "md",
  logoHeaderFreeHeightPx: null,
  logoHeaderOverlayPath: BRAND_LOGO_INVERTED,
  logoHeaderOverlaySize: "md",
  logoHeaderOverlayFreeHeightPx: null,
  logoFooterPath: BRAND_LOGO_INVERTED,
  logoFooterSize: "md",
  logoFooterFreeHeightPx: null,
  logoCmsPath: BRAND_LOGO,
  logoCmsSize: "md",
  logoCmsFreeHeightPx: null,
  logoMarkPath: BRAND_MARK,
  logoMarkSize: "sm",
  logoMarkFreeHeightPx: null,
  faviconPath: BRAND_MARK,
  supportEmail: "info@ngktours.com",
  supportPhone: "+123456789",
  supportAddress: "71 St, Suite 900 San Francisco, United States",
  socialFacebookUrl: "",
  socialInstagramUrl: "",
  socialTwitterUrl: "",
  socialYoutubeUrl: "",
  socialLinkedinUrl: "",
  copyrightText: "All rights reserved.",
  updatedAt: null,
};

export function buildBrandSiteUrl(domain: string): string {
  const cleaned = domain.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/+$/, "");
  if (!cleaned) return BRAND_SITE_URL;
  return `https://${cleaned}`;
}
