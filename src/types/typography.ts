export const TYPOGRAPHY_SUPPORTED_WEIGHTS = [
  100, 200, 300, 400, 500, 600, 700, 800, 900,
] as const;

export type TypographyWeight = (typeof TYPOGRAPHY_SUPPORTED_WEIGHTS)[number];

export const TYPOGRAPHY_FONT_REGISTRY = {
  alexandria: {
    key: "alexandria",
    label: "Alexandria",
    cssStack: "var(--font-app), ui-sans-serif, system-ui, sans-serif",
    supportedWeights: TYPOGRAPHY_SUPPORTED_WEIGHTS,
  },
} as const;

export type TypographyFontFamilyKey = keyof typeof TYPOGRAPHY_FONT_REGISTRY;

export type TypographyScope = "storefront" | "cms";

/** Font-family selection only; sizing/weight/line-height stay component-owned. */
export type TypographyScopeConfig = {
  fontFamily: TypographyFontFamilyKey;
};

export type TypographySettings = {
  storefront: TypographyScopeConfig;
  cms: TypographyScopeConfig;
  updatedAt: string | null;
  updatedBy: string | null;
};

export type TypographySettingsInput = {
  storefront: TypographyScopeConfig;
  cms: TypographyScopeConfig;
};

export type TypographySettingsResult = {
  settings: TypographySettings;
  migrationPending: boolean;
  error?: string | null;
};

export const TYPOGRAPHY_SCOPE_CONFIG_KEYS = [
  "fontFamily",
] as const satisfies readonly (keyof TypographyScopeConfig)[];

export const DEFAULT_STOREFRONT_TYPOGRAPHY_CONFIG: TypographyScopeConfig = {
  fontFamily: "alexandria",
};

export const DEFAULT_CMS_TYPOGRAPHY_CONFIG: TypographyScopeConfig = {
  fontFamily: "alexandria",
};

export const DEFAULT_TYPOGRAPHY_SETTINGS: TypographySettings = {
  storefront: DEFAULT_STOREFRONT_TYPOGRAPHY_CONFIG,
  cms: DEFAULT_CMS_TYPOGRAPHY_CONFIG,
  updatedAt: null,
  updatedBy: null,
};
