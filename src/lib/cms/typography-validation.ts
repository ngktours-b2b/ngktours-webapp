import type { CSSProperties } from "react";
import {
  DEFAULT_CMS_TYPOGRAPHY_CONFIG,
  DEFAULT_STOREFRONT_TYPOGRAPHY_CONFIG,
  DEFAULT_TYPOGRAPHY_SETTINGS,
  TYPOGRAPHY_FONT_REGISTRY,
  TYPOGRAPHY_SCOPE_CONFIG_KEYS,
  type TypographyFontFamilyKey,
  type TypographyScope,
  type TypographyScopeConfig,
  type TypographySettings,
  type TypographySettingsInput,
} from "@/types/typography";

export type TypographyValidationResult<T> =
  | { ok: true; value: T }
  | { ok: false; error: string };

const ALLOWED_SCOPE_KEYS = new Set<string>(TYPOGRAPHY_SCOPE_CONFIG_KEYS);
const ALLOWED_TOP_LEVEL_KEYS = new Set<string>(["storefront", "cms"]);

/** Legacy size/weight keys that may still exist in stored JSONB rows. */
const LEGACY_SCOPE_KEYS = new Set<string>([
  "bodyWeight",
  "headingWeight",
  "navWeight",
  "buttonWeight",
  "bodySizePx",
  "smallSizePx",
  "h1SizePx",
  "h2SizePx",
  "h3SizePx",
  "h4SizePx",
  "bodyLineHeight",
  "headingLineHeight",
  "letterSpacingEm",
]);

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

/**
 * Strict validator for CMS save payloads: only `fontFamily` is allowed.
 */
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

  return {
    ok: true,
    value: {
      fontFamily: raw.fontFamily,
    },
  };
}

/**
 * Lenient reader for stored DB rows: extracts a valid `fontFamily` and ignores
 * legacy size/weight/line-height keys so existing rows keep working without a
 * destructive migration.
 */
export function resolveTypographyScopeConfigFromStored(
  raw: unknown,
  fallback: TypographyScopeConfig,
): TypographyScopeConfig {
  if (!isPlainObject(raw)) {
    return { ...fallback };
  }

  for (const key of Object.keys(raw)) {
    if (!ALLOWED_SCOPE_KEYS.has(key) && !LEGACY_SCOPE_KEYS.has(key)) {
      return { ...fallback };
    }
  }

  if (!isTypographyFontFamilyKey(raw.fontFamily)) {
    return { ...fallback };
  }

  return { fontFamily: raw.fontFamily };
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
 * Preserves font-family from legacy full configs while ignoring size/weight keys.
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

  return {
    storefront: resolveTypographyScopeConfigFromStored(
      row.storefront_config,
      DEFAULT_STOREFRONT_TYPOGRAPHY_CONFIG,
    ),
    cms: resolveTypographyScopeConfigFromStored(
      row.cms_config,
      DEFAULT_CMS_TYPOGRAPHY_CONFIG,
    ),
    updatedAt: typeof row.updated_at === "string" ? row.updated_at : null,
    updatedBy: typeof row.updated_by === "string" ? row.updated_by : null,
  };
}

export type TypographyCssVars = CSSProperties & Record<`--${string}`, string>;

/**
 * Converts a validated `TypographyScopeConfig` into a React-compatible inline
 * CSS custom property map. Only `--font-family` is emitted; component CSS owns
 * sizes, weights, and line heights.
 */
export function buildTypographyCssVars(
  config: TypographyScopeConfig,
): TypographyCssVars {
  const fontFamily = isTypographyFontFamilyKey(config.fontFamily)
    ? config.fontFamily
    : DEFAULT_STOREFRONT_TYPOGRAPHY_CONFIG.fontFamily;
  const fontMeta = TYPOGRAPHY_FONT_REGISTRY[fontFamily];

  return {
    "--font-family": fontMeta.cssStack,
  };
}
