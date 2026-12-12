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

export type TypographyScopeConfig = {
  fontFamily: TypographyFontFamilyKey;
  bodyWeight: TypographyWeight;
  headingWeight: TypographyWeight;
  navWeight: TypographyWeight;
  buttonWeight: TypographyWeight;
  bodySizePx: number;
  smallSizePx: number;
  h1SizePx: number;
  h2SizePx: number;
  h3SizePx: number;
  h4SizePx: number;
  bodyLineHeight: number;
  headingLineHeight: number;
  letterSpacingEm: number;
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

export type NumericBound = {
  readonly min: number;
  readonly max: number;
  readonly integer: boolean;
};

export const TYPOGRAPHY_NUMERIC_BOUNDS = {
  bodySizePx: { min: 12, max: 18, integer: true },
  smallSizePx: { min: 10, max: 15, integer: true },
  h1SizePx: { min: 24, max: 56, integer: true },
  h2SizePx: { min: 20, max: 44, integer: true },
  h3SizePx: { min: 16, max: 32, integer: true },
  h4SizePx: { min: 14, max: 24, integer: true },
  bodyLineHeight: { min: 1.2, max: 2.0, integer: false },
  headingLineHeight: { min: 1.05, max: 1.5, integer: false },
  letterSpacingEm: { min: -0.04, max: 0.08, integer: false },
} as const satisfies Record<
  Exclude<
    keyof TypographyScopeConfig,
    "fontFamily" | "bodyWeight" | "headingWeight" | "navWeight" | "buttonWeight"
  >,
  NumericBound
>;

export const TYPOGRAPHY_SCOPE_CONFIG_KEYS = [
  "fontFamily",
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
] as const satisfies readonly (keyof TypographyScopeConfig)[];

export const DEFAULT_STOREFRONT_TYPOGRAPHY_CONFIG: TypographyScopeConfig = {
  fontFamily: "alexandria",
  bodyWeight: 400,
  headingWeight: 700,
  navWeight: 500,
  buttonWeight: 500,
  bodySizePx: 14,
  smallSizePx: 12,
  h1SizePx: 36,
  h2SizePx: 28,
  h3SizePx: 22,
  h4SizePx: 18,
  bodyLineHeight: 1.5,
  headingLineHeight: 1.2,
  letterSpacingEm: 0,
};

export const DEFAULT_CMS_TYPOGRAPHY_CONFIG: TypographyScopeConfig = {
  fontFamily: "alexandria",
  bodyWeight: 400,
  headingWeight: 600,
  navWeight: 500,
  buttonWeight: 500,
  bodySizePx: 14,
  smallSizePx: 12,
  h1SizePx: 28,
  h2SizePx: 22,
  h3SizePx: 18,
  h4SizePx: 16,
  bodyLineHeight: 1.5,
  headingLineHeight: 1.25,
  letterSpacingEm: 0,
};

export const DEFAULT_TYPOGRAPHY_SETTINGS: TypographySettings = {
  storefront: DEFAULT_STOREFRONT_TYPOGRAPHY_CONFIG,
  cms: DEFAULT_CMS_TYPOGRAPHY_CONFIG,
  updatedAt: null,
  updatedBy: null,
};
