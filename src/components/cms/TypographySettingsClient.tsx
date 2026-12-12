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
  type TypographyFontFamilyKey,
  type TypographyScope,
  type TypographyScopeConfig,
  type TypographySettings,
} from "@/types/typography";

type TypographySettingsClientProps = {
  initialSettings: TypographySettings;
  migrationPending: boolean;
  loadError: string | null;
};

const FIELD_GUIDANCE: Record<TypographyScope, string> = {
  storefront:
    "Controls the primary font family across the public Storefront (header, pages, cards, modals, and footer). Uses the self-hosted Alexandria font. Component sizes, weights, and line heights remain independent.",
  cms:
    "Controls the primary font family across the CMS dashboard and CMS sign-in screen. Uses the self-hosted Alexandria font. Component sizes, weights, and line heights remain independent.",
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
  return a.fontFamily === b.fontFamily;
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
    setActiveDraft((prev) => ({
      ...prev,
      fontFamily: fontKey,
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
            Choose independent Storefront and CMS font families. Sizes, weights,
            and line heights stay under each component&apos;s own styles.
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
                  text={FIELD_GUIDANCE[activeScope]}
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
                  font family (component sizing is unchanged)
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
              <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5">
                <div className="mb-1 text-[11px] font-medium uppercase tracking-wider text-slate-400">
                  {previewDir === "ltr" ? "Navigation" : "شريط التنقل"}
                </div>
                <nav
                  aria-label="Typography preview navigation"
                  className="flex flex-wrap items-center gap-4 text-sm font-medium text-slate-800"
                >
                  <span>{previewDir === "ltr" ? "Tours" : "الجولات"}</span>
                  <span>{previewDir === "ltr" ? "Packages" : "الباقات"}</span>
                  <span>{previewDir === "ltr" ? "Hotels" : "الفنادق"}</span>
                  <span>{previewDir === "ltr" ? "Transfers" : "النقل"}</span>
                </nav>
              </div>

              <div className="space-y-2.5">
                <div className="text-3xl font-bold text-slate-900">
                  {previewDir === "ltr"
                    ? "H1 — Discover Dubai & Beyond"
                    : "عنوان ١ — اكتشف دبي وما حولها"}
                </div>
                <div className="text-2xl font-semibold text-slate-900">
                  {previewDir === "ltr"
                    ? "H2 — Curated Experiences"
                    : "عنوان ٢ — تجارب سياحية مختارة"}
                </div>
                <div className="text-xl font-semibold text-slate-900">
                  {previewDir === "ltr"
                    ? "H3 — Desert Safari & Marina Cruise"
                    : "عنوان ٣ — سفاري الصحراء ورحلة المارينا"}
                </div>
                <div className="text-lg font-semibold text-slate-800">
                  {previewDir === "ltr"
                    ? "H4 — Flexible Booking Highlights"
                    : "عنوان ٤ — مزايا الحجز المرن"}
                </div>
              </div>

              <p className="text-sm leading-relaxed text-slate-700">
                {previewDir === "ltr"
                  ? "Experience seamless travel planning with instant confirmation, curated itineraries, and dedicated regional specialists across every destination."
                  : "استمتع بتخطيط رحلات سلس مع تأكيد فوري وبرامج سياحية مختارة بعناية ودعم متخصص في جميع الوجهات."}
              </p>

              <p className="text-xs text-slate-500">
                {previewDir === "ltr"
                  ? "Small caption text — Prices and availability are confirmed dynamically at checkout."
                  : "نص توضيحي صغير — يتم تأكيد الأسعار والتوفر تلقائياً عند إتمام الحجز."}
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button type="button" className="btn">
                  {previewDir === "ltr" ? "Primary Button" : "زر أساسي"}
                </button>
                <button
                  type="button"
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-800 transition hover:bg-slate-50"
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
              <strong>CMS</strong> font-family settings to the canonical NGK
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
