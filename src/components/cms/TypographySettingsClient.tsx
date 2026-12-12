"use client";

import { useMemo, useState, useTransition } from "react";
import {
  resetTypographySettingsAction,
  saveTypographySettingsAction,
} from "@/app/cmsadmin/dashboard/settings/typography/actions";
import {
  buildTypographyCssVars,
  validateTypographyScopeConfig,
} from "@/lib/cms/typography-validation";
import {
  TYPOGRAPHY_FONT_REGISTRY,
  TYPOGRAPHY_NUMERIC_BOUNDS,
  type TypographyFontFamilyKey,
  type TypographyScope,
  type TypographyScopeConfig,
  type TypographySettings,
  type TypographyWeight,
} from "@/types/typography";

type TypographySettingsClientProps = {
  initialSettings: TypographySettings;
  migrationPending: boolean;
  loadError: string | null;
};

type NumericFieldKey = keyof typeof TYPOGRAPHY_NUMERIC_BOUNDS;

type NumericFieldMeta = {
  key: NumericFieldKey;
  label: string;
  unit: string;
  step: number;
};

const WEIGHT_FIELDS: ReadonlyArray<{
  key: "bodyWeight" | "headingWeight" | "navWeight" | "buttonWeight";
  label: string;
}> = [
  { key: "bodyWeight", label: "Body Text Weight" },
  { key: "headingWeight", label: "Heading Weight" },
  { key: "navWeight", label: "Navigation Weight" },
  { key: "buttonWeight", label: "Button Weight" },
];

const SCALE_FIELDS: ReadonlyArray<NumericFieldMeta> = [
  { key: "bodySizePx", label: "Body Font Size", unit: "px", step: 1 },
  { key: "smallSizePx", label: "Small / Caption Size", unit: "px", step: 1 },
  { key: "h1SizePx", label: "H1 Size", unit: "px", step: 1 },
  { key: "h2SizePx", label: "H2 Size", unit: "px", step: 1 },
  { key: "h3SizePx", label: "H3 Size", unit: "px", step: 1 },
  { key: "h4SizePx", label: "H4 Size", unit: "px", step: 1 },
  { key: "bodyLineHeight", label: "Body Line Height", unit: "unitless", step: 0.05 },
  { key: "headingLineHeight", label: "Heading Line Height", unit: "unitless", step: 0.05 },
  { key: "letterSpacingEm", label: "Letter Spacing (LTR)", unit: "em", step: 0.005 },
];

const WEIGHT_LABELS: Record<TypographyWeight, string> = {
  100: "100 — Thin",
  200: "200 — Extra Light",
  300: "300 — Light",
  400: "400 — Regular",
  500: "500 — Medium",
  600: "600 — Semi Bold",
  700: "700 — Bold",
  800: "800 — Extra Bold",
  900: "900 — Black",
};

type TypographyFieldKey = keyof TypographyScopeConfig;

const FIELD_GUIDANCE: Record<
  TypographyScope,
  Record<TypographyFieldKey, string>
> = {
  storefront: {
    fontFamily:
      "Controls the primary font family across the public Storefront (header, pages, cards, modals, and footer). Uses the self-hosted Alexandria font.",
    bodyWeight:
      "Controls the font weight for ordinary paragraphs and default body text across Storefront pages.",
    headingWeight:
      "Controls the font weight for Storefront headings, including hero titles, featured section titles, tour detail titles, footer headings, and tour/search/featured card titles.",
    navWeight:
      "Controls the font weight for Storefront header links, dropdown menu items, hero badges, and footer contact links.",
    buttonWeight:
      "Controls the font weight for Storefront action buttons, search CTA buttons, and section 'View more' links.",
    bodySizePx:
      "Controls the base font size for Storefront body text and standard paragraphs.",
    smallSizePx:
      "Controls small captions, helper text, and card metadata chips across the Storefront.",
    h1SizePx:
      "Controls main Storefront H1 titles, including the homepage hero title (responsive clamp), search page headings, and main tour/hotel/transfer detail titles.",
    h2SizePx:
      "Controls major Storefront H2 section headings, including homepage featured section titles and filter panel headings.",
    h3SizePx:
      "Controls Storefront H3 subheadings, including tour detail section headings (About, Itinerary, Cancellation Policy) and summary headings.",
    h4SizePx:
      "Controls Storefront H4 titles and card titles, including homepage/hub tour card titles, search result card titles, featured card titles, and detail sub-card headings.",
    bodyLineHeight:
      "Controls line spacing for Storefront paragraphs, hero subtitles, and footer descriptions/contact lists.",
    headingLineHeight:
      "Controls line spacing for Storefront headings (H1–H4), hero titles, section headings, detail titles, and card titles.",
    letterSpacingEm:
      "Controls letter spacing for Latin (English/Spanish) Storefront body text. Automatically forced to 0em in Arabic / RTL to preserve cursive letter joining.",
  },
  cms: {
    fontFamily:
      "Controls the primary font family across the CMS dashboard and CMS sign-in screen. Uses the self-hosted Alexandria font.",
    bodyWeight:
      "Controls the font weight for standard paragraphs and default body text across CMS dashboard and settings pages.",
    headingWeight:
      "Controls the font weight for CMS page titles, card section headings, and modal headings (H1–H4).",
    navWeight:
      "Controls the font weight for CMS sidebar navigation links and collapsible menu group buttons.",
    buttonWeight:
      "Controls the font weight for CMS action, save, reset, and modal buttons.",
    bodySizePx:
      "Controls the base font size for standard paragraphs and default text in the CMS dashboard and sign-in screen.",
    smallSizePx:
      "Controls small captions and helper text (small, figcaption, and helper paragraphs) across CMS forms and settings cards.",
    h1SizePx:
      "Controls main CMS H1 page titles across the Dashboard, Settings pages, Tours Manager, Tour Editor, Pricing & Availability, Media Gallery, and User Management.",
    h2SizePx:
      "Controls CMS H2 card headers, settings section titles, and confirmation dialog titles.",
    h3SizePx:
      "Controls CMS H3 sub-section headings across editors, cards, and settings panels.",
    h4SizePx:
      "Controls CMS H4 compact headings across nested cards and panels.",
    bodyLineHeight:
      "Controls line spacing for CMS body text and helper descriptions.",
    headingLineHeight:
      "Controls line spacing for CMS headings (H1–H4) across dashboard pages and dialogs.",
    letterSpacingEm:
      "Controls letter spacing for LTR CMS body text. Automatically forced to 0em in RTL views.",
  },
};

function FieldInfoTooltip({
  id,
  label,
  text,
}: {
  id: string;
  label: string;
  text: string;
}) {
  const [open, setOpen] = useState(false);

  return (
    <span
      className="relative inline-flex items-center"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <button
        type="button"
        aria-label={`About ${label}`}
        aria-expanded={open}
        aria-describedby={open ? id : undefined}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onClick={() => setOpen((prev) => !prev)}
        className="inline-flex h-4 w-4 items-center justify-center rounded-full border border-slate-300 bg-slate-50 text-[10px] font-semibold leading-none text-slate-500 transition hover:border-blue-400 hover:bg-blue-50 hover:text-blue-600 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
      >
        i
      </button>
      {open ? (
        <span
          id={id}
          role="tooltip"
          className="pointer-events-none absolute bottom-full start-1/2 z-30 mb-2 w-64 -translate-x-1/2 rounded-lg bg-slate-900 px-3 py-2 text-xs font-normal leading-relaxed text-slate-100 shadow-lg"
        >
          {text}
        </span>
      ) : null}
    </span>
  );
}

function configsEqual(a: TypographyScopeConfig, b: TypographyScopeConfig): boolean {
  return (
    a.fontFamily === b.fontFamily &&
    a.bodyWeight === b.bodyWeight &&
    a.headingWeight === b.headingWeight &&
    a.navWeight === b.navWeight &&
    a.buttonWeight === b.buttonWeight &&
    a.bodySizePx === b.bodySizePx &&
    a.smallSizePx === b.smallSizePx &&
    a.h1SizePx === b.h1SizePx &&
    a.h2SizePx === b.h2SizePx &&
    a.h3SizePx === b.h3SizePx &&
    a.h4SizePx === b.h4SizePx &&
    a.bodyLineHeight === b.bodyLineHeight &&
    a.headingLineHeight === b.headingLineHeight &&
    a.letterSpacingEm === b.letterSpacingEm
  );
}

export function TypographySettingsClient({
  initialSettings,
  migrationPending: initialMigrationPending,
  loadError,
}: TypographySettingsClientProps) {
  const [saved, setSaved] = useState<TypographySettings>(initialSettings);
  const [storefrontDraft, setStorefrontDraft] = useState<TypographyScopeConfig>(
    () => ({ ...initialSettings.storefront }),
  );
  const [cmsDraft, setCmsDraft] = useState<TypographyScopeConfig>(() => ({
    ...initialSettings.cms,
  }));
  const [activeScope, setActiveScope] = useState<TypographyScope>("storefront");
  const [previewDir, setPreviewDir] = useState<"ltr" | "rtl">("ltr");
  const [migrationPending, setMigrationPending] = useState(initialMigrationPending);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(loadError);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [isPending, startTransition] = useTransition();

  const activeDraft =
    activeScope === "storefront" ? storefrontDraft : cmsDraft;

  const setActiveDraft = (
    updater: (prev: TypographyScopeConfig) => TypographyScopeConfig,
  ) => {
    setStatusMessage(null);
    setErrorMessage(null);
    if (activeScope === "storefront") {
      setStorefrontDraft(updater);
    } else {
      setCmsDraft(updater);
    }
  };

  const storefrontValidation = useMemo(
    () => validateTypographyScopeConfig(storefrontDraft, "storefront"),
    [storefrontDraft],
  );
  const cmsValidation = useMemo(
    () => validateTypographyScopeConfig(cmsDraft, "cms"),
    [cmsDraft],
  );

  const activeValidation =
    activeScope === "storefront" ? storefrontValidation : cmsValidation;

  const isStorefrontDirty = !configsEqual(storefrontDraft, saved.storefront);
  const isCmsDirty = !configsEqual(cmsDraft, saved.cms);
  const isAnyDirty = isStorefrontDirty || isCmsDirty;
  const isAllValid = storefrontValidation.ok && cmsValidation.ok;

  const activeFontMeta = TYPOGRAPHY_FONT_REGISTRY[activeDraft.fontFamily];
  const previewStyle = useMemo(
    () => buildTypographyCssVars(activeDraft),
    [activeDraft],
  );

  const handleFontFamilyChange = (nextKey: string) => {
    if (!Object.prototype.hasOwnProperty.call(TYPOGRAPHY_FONT_REGISTRY, nextKey)) {
      return;
    }
    const fontKey = nextKey as TypographyFontFamilyKey;
    const supported = TYPOGRAPHY_FONT_REGISTRY[fontKey].supportedWeights;
    const clampWeight = (w: TypographyWeight): TypographyWeight =>
      (supported as readonly number[]).includes(w) ? w : supported[0];

    setActiveDraft((prev) => ({
      ...prev,
      fontFamily: fontKey,
      bodyWeight: clampWeight(prev.bodyWeight),
      headingWeight: clampWeight(prev.headingWeight),
      navWeight: clampWeight(prev.navWeight),
      buttonWeight: clampWeight(prev.buttonWeight),
    }));
  };

  const handleWeightChange = (
    field: "bodyWeight" | "headingWeight" | "navWeight" | "buttonWeight",
    raw: string,
  ) => {
    const parsed = Number.parseInt(raw, 10);
    if (!Number.isFinite(parsed)) return;
    setActiveDraft((prev) => ({
      ...prev,
      [field]: parsed as TypographyWeight,
    }));
  };

  const handleNumericChange = (field: NumericFieldKey, raw: string) => {
    const parsed = Number(raw);
    if (raw.trim() === "" || !Number.isFinite(parsed)) {
      setActiveDraft((prev) => ({
        ...prev,
        [field]: Number.NaN,
      }));
      return;
    }
    setActiveDraft((prev) => ({
      ...prev,
      [field]: parsed,
    }));
  };

  const handleSave = () => {
    if (!isAllValid || migrationPending) return;
    setStatusMessage(null);
    setErrorMessage(null);

    startTransition(async () => {
      const res = await saveTypographySettingsAction({
        storefront: storefrontDraft,
        cms: cmsDraft,
      });

      if (!res.ok) {
        setErrorMessage(res.error ?? "Unable to save typography settings.");
        return;
      }

      if (res.settings) {
        setSaved(res.settings);
        setStorefrontDraft({ ...res.settings.storefront });
        setCmsDraft({ ...res.settings.cms });
      }
      if (typeof res.migrationPending === "boolean") {
        setMigrationPending(res.migrationPending);
      }
      setStatusMessage(res.message ?? "Typography settings saved.");
    });
  };

  const handleConfirmReset = () => {
    setConfirmResetOpen(false);
    setStatusMessage(null);
    setErrorMessage(null);

    startTransition(async () => {
      const res = await resetTypographySettingsAction();
      if (!res.ok) {
        setErrorMessage(res.error ?? "Unable to reset typography settings.");
        return;
      }

      if (res.settings) {
        setSaved(res.settings);
        setStorefrontDraft({ ...res.settings.storefront });
        setCmsDraft({ ...res.settings.cms });
      }
      if (typeof res.migrationPending === "boolean") {
        setMigrationPending(res.migrationPending);
      }
      setStatusMessage(
        res.message ?? "Typography settings restored to defaults.",
      );
    });
  };

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      {/* Page Header */}
      <div className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-white p-5 shadow-xs sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">
            Typography Settings
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Configure independent Storefront and CMS typography tokens backed by
            the self-hosted Alexandria font.
          </p>
          {saved.updatedAt ? (
            <p className="mt-1 text-xs text-slate-500">
              Last updated: {new Date(saved.updatedAt).toLocaleString()}
            </p>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={isPending || migrationPending}
            onClick={() => setConfirmResetOpen(true)}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Reset to Defaults
          </button>
          <button
            type="button"
            disabled={isPending || migrationPending || !isAllValid || !isAnyDirty}
            onClick={handleSave}
            className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white shadow-xs transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isPending ? "Saving..." : "Save Changes"}
          </button>
        </div>
      </div>

      {/* Banners */}
      {migrationPending ? (
        <div
          role="alert"
          className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900"
        >
          <strong>Database patch pending:</strong> The{" "}
          <code className="rounded bg-amber-100 px-1 py-0.5 text-xs">
            cms_typography_settings
          </code>{" "}
          table is not installed yet. Apply{" "}
          <code className="rounded bg-amber-100 px-1 py-0.5 text-xs">
            database-ngk-patch.sql
          </code>{" "}
          in the Supabase SQL Editor before saving typography settings.
        </div>
      ) : null}

      {errorMessage ? (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          {errorMessage}
        </div>
      ) : null}

      {statusMessage ? (
        <div
          role="status"
          className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800"
        >
          {statusMessage}
        </div>
      ) : null}

      {/* Scope Tabs */}
      <div
        role="tablist"
        aria-label="Typography scopes"
        className="inline-flex rounded-xl border border-slate-200 bg-white p-1 shadow-xs"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeScope === "storefront"}
          onClick={() => setActiveScope("storefront")}
          className={`flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition ${
            activeScope === "storefront"
              ? "bg-blue-600 text-white shadow-xs"
              : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
          }`}
        >
          <span>Storefront Typography</span>
          {isStorefrontDirty ? (
            <span
              className={`h-2 w-2 rounded-full ${
                activeScope === "storefront" ? "bg-amber-300" : "bg-amber-500"
              }`}
              title="Unsaved storefront changes"
            />
          ) : null}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeScope === "cms"}
          onClick={() => setActiveScope("cms")}
          className={`flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition ${
            activeScope === "cms"
              ? "bg-blue-600 text-white shadow-xs"
              : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
          }`}
        >
          <span>CMS Typography</span>
          {isCmsDirty ? (
            <span
              className={`h-2 w-2 rounded-full ${
                activeScope === "cms" ? "bg-amber-300" : "bg-amber-500"
              }`}
              title="Unsaved CMS changes"
            />
          ) : null}
        </button>
      </div>

      {/* Main Two-Column Grid: Controls + Sticky Live Preview */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Controls Column */}
        <div className="space-y-6 lg:col-span-7">
          {!activeValidation.ok ? (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
            >
              {activeValidation.error}
            </div>
          ) : null}

          {/* Font Family Card */}
          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <h2 className="text-base font-semibold text-slate-900">
              Font Family
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Only approved, locally hosted NGK fonts are selectable. External
              font URLs and raw CSS stacks are disabled for security and
              performance.
            </p>

            <div className="mt-4">
              <div className="flex items-center gap-1.5">
                <label
                  htmlFor={`${activeScope}-font-family`}
                  className="block text-sm font-medium text-slate-700"
                >
                  {activeScope === "storefront"
                    ? "Storefront Font Family"
                    : "CMS Font Family"}
                </label>
                <FieldInfoTooltip
                  id={`${activeScope}-font-family-tip`}
                  label={
                    activeScope === "storefront"
                      ? "Storefront Font Family"
                      : "CMS Font Family"
                  }
                  text={FIELD_GUIDANCE[activeScope].fontFamily}
                />
              </div>
              <select
                id={`${activeScope}-font-family`}
                value={activeDraft.fontFamily}
                onChange={(e) => handleFontFamilyChange(e.target.value)}
                disabled={isPending || migrationPending}
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 disabled:opacity-60"
              >
                {Object.values(TYPOGRAPHY_FONT_REGISTRY).map((font) => (
                  <option key={font.key} value={font.key}>
                    {font.label}
                  </option>
                ))}
              </select>
              <p className="mt-1.5 text-xs text-slate-500">
                Resolved stack:{" "}
                <code className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-700">
                  {activeFontMeta.cssStack}
                </code>
              </p>
            </div>
          </section>

          {/* Font Weights Card */}
          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <h2 className="text-base font-semibold text-slate-900">
              Font Weights
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Weights supported by {activeFontMeta.label} (100–900).
            </p>

            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
              {WEIGHT_FIELDS.map(({ key, label }) => (
                <div key={key}>
                  <div className="flex items-center gap-1.5">
                    <label
                      htmlFor={`${activeScope}-${key}`}
                      className="block text-sm font-medium text-slate-700"
                    >
                      {label}
                    </label>
                    <FieldInfoTooltip
                      id={`${activeScope}-${key}-tip`}
                      label={label}
                      text={FIELD_GUIDANCE[activeScope][key]}
                    />
                  </div>
                  <select
                    id={`${activeScope}-${key}`}
                    value={String(activeDraft[key])}
                    onChange={(e) => handleWeightChange(key, e.target.value)}
                    disabled={isPending || migrationPending}
                    className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 disabled:opacity-60"
                  >
                    {activeFontMeta.supportedWeights.map((weight) => (
                      <option key={weight} value={weight}>
                        {WEIGHT_LABELS[weight]}
                      </option>
                    ))}
                  </select>
                </div>
              ))}
            </div>
          </section>

          {/* Typography Scale & Rhythm Card */}
          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <h2 className="text-base font-semibold text-slate-900">
              Typography Scale &amp; Rhythm
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              All values are bounded for readability and layout stability.
              Non-zero letter spacing is automatically disabled in Arabic / RTL
              views to preserve cursive glyph joining.
            </p>

            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
              {SCALE_FIELDS.map(({ key, label, unit, step }) => {
                const bound = TYPOGRAPHY_NUMERIC_BOUNDS[key];
                const rawVal = activeDraft[key];
                const isInvalid =
                  !Number.isFinite(rawVal) ||
                  rawVal < bound.min ||
                  rawVal > bound.max ||
                  (bound.integer && !Number.isInteger(rawVal));

                return (
                  <div key={key}>
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <label
                          htmlFor={`${activeScope}-${key}`}
                          className="block text-sm font-medium text-slate-700"
                        >
                          {label}
                        </label>
                        <FieldInfoTooltip
                          id={`${activeScope}-${key}-tip`}
                          label={label}
                          text={FIELD_GUIDANCE[activeScope][key]}
                        />
                      </div>
                      <span className="text-xs text-slate-500">
                        {bound.min}–{bound.max}{" "}
                        {unit === "unitless" ? "" : unit}
                      </span>
                    </div>
                    <div className="relative mt-1.5">
                      <input
                        id={`${activeScope}-${key}`}
                        type="number"
                        min={bound.min}
                        max={bound.max}
                        step={step}
                        value={Number.isFinite(rawVal) ? rawVal : ""}
                        onChange={(e) =>
                          handleNumericChange(key, e.target.value)
                        }
                        disabled={isPending || migrationPending}
                        aria-invalid={isInvalid}
                        className={`w-full rounded-lg border bg-white px-3 py-2 pe-16 text-sm text-slate-900 focus:outline-none focus:ring-2 disabled:opacity-60 ${
                          isInvalid
                            ? "border-red-400 focus:border-red-500 focus:ring-red-500/20"
                            : "border-slate-300 focus:border-blue-500 focus:ring-blue-500/20"
                        }`}
                      />
                      <span className="pointer-events-none absolute inset-y-0 end-3 flex items-center text-xs font-medium text-slate-400">
                        {unit}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>

        {/* Sticky Live Preview Column */}
        <div className="lg:col-span-5">
          <section className="sticky top-20 rounded-xl border border-slate-200 bg-white shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-3.5">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Live Preview
                </h2>
                <p className="text-xs text-slate-500">
                  {activeScope === "storefront"
                    ? "Storefront draft"
                    : "CMS draft"}{" "}
                  (unsaved changes)
                </p>
              </div>

              <div
                className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs"
                role="group"
                aria-label="Preview text direction"
              >
                <button
                  type="button"
                  onClick={() => setPreviewDir("ltr")}
                  className={`rounded-md px-2.5 py-1 font-medium transition ${
                    previewDir === "ltr"
                      ? "bg-white text-slate-900 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  LTR (EN)
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewDir("rtl")}
                  className={`rounded-md px-2.5 py-1 font-medium transition ${
                    previewDir === "rtl"
                      ? "bg-white text-slate-900 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  RTL (AR)
                </button>
              </div>
            </div>

            <div
              dir={previewDir}
              className="ngk-typography-scope space-y-5 p-5"
              style={previewStyle}
            >
              {/* Sample Navigation */}
              <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5">
                <div className="mb-1 text-[11px] font-medium uppercase tracking-wider text-slate-400">
                  {previewDir === "ltr" ? "Navigation" : "شريط التنقل"}
                </div>
                <nav
                  aria-label="Typography preview navigation"
                  className="flex flex-wrap items-center gap-4 text-slate-800"
                  style={{ fontWeight: "var(--font-weight-nav)" }}
                >
                  <span>{previewDir === "ltr" ? "Tours" : "الجولات"}</span>
                  <span>{previewDir === "ltr" ? "Packages" : "الباقات"}</span>
                  <span>{previewDir === "ltr" ? "Hotels" : "الفنادق"}</span>
                  <span>{previewDir === "ltr" ? "Transfers" : "النقل"}</span>
                </nav>
              </div>

              {/* Headings H1-H4 */}
              <div className="space-y-2.5">
                <div
                  className="text-slate-900"
                  style={{
                    fontSize: "var(--font-size-h1)",
                    fontWeight: "var(--font-weight-heading)",
                    lineHeight: "var(--line-height-heading)",
                  }}
                >
                  {previewDir === "ltr"
                    ? "H1 — Discover Dubai & Beyond"
                    : "عنوان ١ — اكتشف دبي وما حولها"}
                </div>
                <div
                  className="text-slate-900"
                  style={{
                    fontSize: "var(--font-size-h2)",
                    fontWeight: "var(--font-weight-heading)",
                    lineHeight: "var(--line-height-heading)",
                  }}
                >
                  {previewDir === "ltr"
                    ? "H2 — Curated Experiences"
                    : "عنوان ٢ — تجارب سياحية مختارة"}
                </div>
                <div
                  className="text-slate-900"
                  style={{
                    fontSize: "var(--font-size-h3)",
                    fontWeight: "var(--font-weight-heading)",
                    lineHeight: "var(--line-height-heading)",
                  }}
                >
                  {previewDir === "ltr"
                    ? "H3 — Desert Safari & Marina Cruise"
                    : "عنوان ٣ — سفاري الصحراء ورحلة المارينا"}
                </div>
                <div
                  className="text-slate-800"
                  style={{
                    fontSize: "var(--font-size-h4)",
                    fontWeight: "var(--font-weight-heading)",
                    lineHeight: "var(--line-height-heading)",
                  }}
                >
                  {previewDir === "ltr"
                    ? "H4 — Flexible Booking Highlights"
                    : "عنوان ٤ — مزايا الحجز المرن"}
                </div>
              </div>

              {/* Body Paragraph */}
              <p className="text-slate-700">
                {previewDir === "ltr"
                  ? "Experience seamless travel planning with instant confirmation, curated itineraries, and dedicated regional specialists across every destination."
                  : "استمتع بتخطيط رحلات سلس مع تأكيد فوري وبرامج سياحية مختارة بعناية ودعم متخصص في جميع الوجهات."}
              </p>

              {/* Small / Caption Text */}
              <p
                className="text-slate-500"
                style={{ fontSize: "var(--font-size-sm)" }}
              >
                {previewDir === "ltr"
                  ? "Small caption text — Prices and availability are confirmed dynamically at checkout."
                  : "نص توضيحي صغير — يتم تأكيد الأسعار والتوفر تلقائياً عند إتمام الحجز."}
              </p>

              {/* Primary & Secondary Buttons */}
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button type="button" className="btn">
                  {previewDir === "ltr" ? "Primary Button" : "زر أساسي"}
                </button>
                <button
                  type="button"
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-slate-800 transition hover:bg-slate-50"
                  style={{
                    fontSize: "var(--btn-font-size, 14px)",
                    fontWeight: "var(--btn-font-weight)",
                  }}
                >
                  {previewDir === "ltr" ? "Secondary Button" : "زر ثانوي"}
                </button>
              </div>
            </div>
          </section>
        </div>
      </div>

      {/* Reset Confirmation Modal */}
      {confirmResetOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="reset-typography-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
            <h2
              id="reset-typography-title"
              className="text-base font-semibold text-slate-900"
            >
              Reset Typography to Defaults?
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              This will restore both <strong>Storefront</strong> and{" "}
              <strong>CMS</strong> typography settings to the canonical NGK
              defaults and invalidate cached layouts immediately.
            </p>
            <div className="mt-5 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmResetOpen(false)}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmReset}
                disabled={isPending}
                className="rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50"
              >
                {isPending ? "Resetting..." : "Confirm Reset"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
