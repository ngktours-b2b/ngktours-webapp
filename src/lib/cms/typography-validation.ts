import type { CSSProperties } from "react";
import {
  DEFAULT_CMS_TYPOGRAPHY_CONFIG,
  DEFAULT_STOREFRONT_TYPOGRAPHY_CONFIG,
  DEFAULT_TYPOGRAPHY_SETTINGS,
  TYPOGRAPHY_FONT_REGISTRY,
  TYPOGRAPHY_NUMERIC_BOUNDS,
  TYPOGRAPHY_SCOPE_CONFIG_KEYS,
  type TypographyFontFamilyKey,
  type TypographyScope,
  type TypographyScopeConfig,
  type TypographySettings,
  type TypographySettingsInput,
  type TypographyWeight,
} from "@/types/typography";

export type TypographyValidationResult<T> =
  | { ok: true; value: T }
  | { ok: false; error: string };

const ALLOWED_SCOPE_KEYS = new Set<string>(TYPOGRAPHY_SCOPE_CONFIG_KEYS);
const ALLOWED_TOP_LEVEL_KEYS = new Set<string>(["storefront", "cms"]);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

export function isTypographyFontFamilyKey(
  value: unknown,
): value is TypographyFontFamilyKey {
  return (
    typeof value === "string" &&
    Object.prototype.hasOwnProperty.call(TYPOGRAPHY_FONT_REGISTRY, value)
  );
}

function validateWeight(
  raw: unknown,
  supportedWeights: readonly TypographyWeight[],
  fieldLabel: string,
): TypographyValidationResult<TypographyWeight> {
  if (typeof raw !== "number" || !Number.isFinite(raw) || !Number.isInteger(raw)) {
    return {
      ok: false,
      error: `${fieldLabel} must be a valid numeric font weight.`,
    };
  }
  if (!(supportedWeights as readonly number[]).includes(raw)) {
    return {
      ok: false,
      error: `${fieldLabel} weight ${raw} is not supported by the selected font.`,
    };
  }
  return { ok: true, value: raw as TypographyWeight };
}

function validateBoundedNumber(
  raw: unknown,
  key: keyof typeof TYPOGRAPHY_NUMERIC_BOUNDS,
  fieldLabel: string,
): TypographyValidationResult<number> {
  if (typeof raw !== "number" || !Number.isFinite(raw)) {
    return {
      ok: false,
      error: `${fieldLabel} must be a finite number.`,
    };
  }
  const bound = TYPOGRAPHY_NUMERIC_BOUNDS[key];
  if (bound.integer && !Number.isInteger(raw)) {
    return {
      ok: false,
      error: `${fieldLabel} must be a whole number.`,
    };
  }
  if (raw < bound.min || raw > bound.max) {
    return {
      ok: false,
      error: `${fieldLabel} must be between ${bound.min} and ${bound.max}.`,
    };
  }
  const normalized = bound.integer ? raw : Math.round(raw * 1000) / 1000;
  return { ok: true, value: normalized };
}

export function validateTypographyScopeConfig(
  raw: unknown,
  scope: TypographyScope,
): TypographyValidationResult<TypographyScopeConfig> {
  if (!isPlainObject(raw)) {
    return {
      ok: false,
      error: `${scope} typography configuration must be a JSON object.`,
    };
  }

  for (const key of Object.keys(raw)) {
    if (!ALLOWED_SCOPE_KEYS.has(key)) {
      return {
        ok: false,
        error: `Unknown ${scope} typography configuration key: "${key}".`,
      };
    }
  }

  if (!isTypographyFontFamilyKey(raw.fontFamily)) {
    return {
      ok: false,
      error: `${scope}.fontFamily must be a supported font family key.`,
    };
  }

  const fontMeta = TYPOGRAPHY_FONT_REGISTRY[raw.fontFamily];
  const supportedWeights = fontMeta.supportedWeights;

  const bodyWeight = validateWeight(
    raw.bodyWeight,
    supportedWeights,
    `${scope}.bodyWeight`,
  );
  if (!bodyWeight.ok) return bodyWeight;

  const headingWeight = validateWeight(
    raw.headingWeight,
    supportedWeights,
    `${scope}.headingWeight`,
  );
  if (!headingWeight.ok) return headingWeight;

  const navWeight = validateWeight(
    raw.navWeight,
    supportedWeights,
    `${scope}.navWeight`,
  );
  if (!navWeight.ok) return navWeight;

  const buttonWeight = validateWeight(
    raw.buttonWeight,
    supportedWeights,
    `${scope}.buttonWeight`,
  );
  if (!buttonWeight.ok) return buttonWeight;

  const bodySizePx = validateBoundedNumber(
    raw.bodySizePx,
    "bodySizePx",
    `${scope}.bodySizePx`,
  );
  if (!bodySizePx.ok) return bodySizePx;

  const smallSizePx = validateBoundedNumber(
    raw.smallSizePx,
    "smallSizePx",
    `${scope}.smallSizePx`,
  );
  if (!smallSizePx.ok) return smallSizePx;

  const h1SizePx = validateBoundedNumber(
    raw.h1SizePx,
    "h1SizePx",
    `${scope}.h1SizePx`,
  );
  if (!h1SizePx.ok) return h1SizePx;

  const h2SizePx = validateBoundedNumber(
    raw.h2SizePx,
    "h2SizePx",
    `${scope}.h2SizePx`,
  );
  if (!h2SizePx.ok) return h2SizePx;

  const h3SizePx = validateBoundedNumber(
    raw.h3SizePx,
    "h3SizePx",
    `${scope}.h3SizePx`,
  );
  if (!h3SizePx.ok) return h3SizePx;

  const h4SizePx = validateBoundedNumber(
    raw.h4SizePx,
    "h4SizePx",
    `${scope}.h4SizePx`,
  );
  if (!h4SizePx.ok) return h4SizePx;

  const bodyLineHeight = validateBoundedNumber(
    raw.bodyLineHeight,
    "bodyLineHeight",
    `${scope}.bodyLineHeight`,
  );
  if (!bodyLineHeight.ok) return bodyLineHeight;

  const headingLineHeight = validateBoundedNumber(
    raw.headingLineHeight,
    "headingLineHeight",
    `${scope}.headingLineHeight`,
  );
  if (!headingLineHeight.ok) return headingLineHeight;

  const letterSpacingEm = validateBoundedNumber(
    raw.letterSpacingEm,
    "letterSpacingEm",
    `${scope}.letterSpacingEm`,
  );
  if (!letterSpacingEm.ok) return letterSpacingEm;

  return {
    ok: true,
    value: {
      fontFamily: raw.fontFamily,
      bodyWeight: bodyWeight.value,
      headingWeight: headingWeight.value,
      navWeight: navWeight.value,
      buttonWeight: buttonWeight.value,
      bodySizePx: bodySizePx.value,
      smallSizePx: smallSizePx.value,
      h1SizePx: h1SizePx.value,
      h2SizePx: h2SizePx.value,
      h3SizePx: h3SizePx.value,
      h4SizePx: h4SizePx.value,
      bodyLineHeight: bodyLineHeight.value,
      headingLineHeight: headingLineHeight.value,
      letterSpacingEm: letterSpacingEm.value,
    },
  };
}

export function validateTypographySettingsInput(
  raw: unknown,
): TypographyValidationResult<TypographySettingsInput> {
  if (!isPlainObject(raw)) {
    return {
      ok: false,
      error: "Typography settings payload must be a JSON object.",
    };
  }

  for (const key of Object.keys(raw)) {
    if (!ALLOWED_TOP_LEVEL_KEYS.has(key)) {
      return {
        ok: false,
        error: `Unknown typography settings key: "${key}".`,
      };
    }
  }

  const storefront = validateTypographyScopeConfig(raw.storefront, "storefront");
  if (!storefront.ok) return storefront;

  const cms = validateTypographyScopeConfig(raw.cms, "cms");
  if (!cms.ok) return cms;

  return {
    ok: true,
    value: {
      storefront: storefront.value,
      cms: cms.value,
    },
  };
}

export type StoredTypographySettingsRow = {
  storefront_config?: unknown;
  cms_config?: unknown;
  updated_at?: string | null;
  updated_by?: string | null;
};

/**
 * Resolves a database row (or missing/malformed record) into a guaranteed-valid
 * `TypographySettings` object by falling back per scope to application defaults.
 */
export function resolveTypographySettingsWithFallback(
  row: StoredTypographySettingsRow | null | undefined,
): TypographySettings {
  if (!row || typeof row !== "object") {
    return {
      storefront: { ...DEFAULT_TYPOGRAPHY_SETTINGS.storefront },
      cms: { ...DEFAULT_TYPOGRAPHY_SETTINGS.cms },
      updatedAt: null,
      updatedBy: null,
    };
  }

  const storefrontResult = validateTypographyScopeConfig(
    row.storefront_config,
    "storefront",
  );
  const cmsResult = validateTypographyScopeConfig(row.cms_config, "cms");

  return {
    storefront: storefrontResult.ok
      ? storefrontResult.value
      : { ...DEFAULT_STOREFRONT_TYPOGRAPHY_CONFIG },
    cms: cmsResult.ok
      ? cmsResult.value
      : { ...DEFAULT_CMS_TYPOGRAPHY_CONFIG },
    updatedAt: typeof row.updated_at === "string" ? row.updated_at : null,
    updatedBy: typeof row.updated_by === "string" ? row.updated_by : null,
  };
}

export type TypographyCssVars = CSSProperties & Record<`--${string}`, string>;

/**
 * Converts a validated `TypographyScopeConfig` into a React-compatible inline
 * CSS custom property map. Re-validates defensively so only validated numbers
 * and code-owned font stacks can ever enter the rendered HTML style attribute.
 */
export function buildTypographyCssVars(
  config: TypographyScopeConfig,
): TypographyCssVars {
  const checked = validateTypographyScopeConfig(config, "storefront");
  const safe = checked.ok ? checked.value : DEFAULT_STOREFRONT_TYPOGRAPHY_CONFIG;
  const fontMeta = TYPOGRAPHY_FONT_REGISTRY[safe.fontFamily];

  return {
    "--font-family": fontMeta.cssStack,
    "--font-size-base": `${safe.bodySizePx}px`,
    "--font-size-sm": `${safe.smallSizePx}px`,
    "--font-size-h1": `${safe.h1SizePx}px`,
    "--font-size-h2": `${safe.h2SizePx}px`,
    "--font-size-h3": `${safe.h3SizePx}px`,
    "--font-size-h4": `${safe.h4SizePx}px`,
    "--font-weight-body": String(safe.bodyWeight),
    "--font-weight-heading": String(safe.headingWeight),
    "--font-weight-nav": String(safe.navWeight),
    "--btn-font-weight": String(safe.buttonWeight),
    "--line-height": String(safe.bodyLineHeight),
    "--line-height-heading": String(safe.headingLineHeight),
    "--letter-spacing-base": `${safe.letterSpacingEm}em`,
  };
}
