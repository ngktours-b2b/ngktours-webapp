"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useState, useTransition } from "react";
import {
  clearBrandingLogoSlotAction,
  updateBrandingSettingsAction,
  type BrandingMutationState,
} from "@/app/cmsadmin/dashboard/content/branding/actions";
import { MediaPicker } from "@/components/cms/MediaPicker";
import { MaterialIcon } from "@/components/ui/MaterialIcon";
import { DEFAULT_BRANDING } from "@/lib/brand";
import {
  BRANDING_LOGO_SIZE_OPTIONS,
  resolveBrandingLogoHeightPx,
} from "@/lib/cms/branding-logo";
import type {
  BrandingLogoSize,
  BrandingLogoSlot,
  BrandingSettings,
} from "@/types/branding";
import type { MediaRole } from "@/types/media";

type BrandingSettingsClientProps = {
  branding: BrandingSettings;
  canManage: boolean;
  migrationPending: boolean;
  r2Configured: boolean;
  r2Missing: string[];
};

const INITIAL_STATE: BrandingMutationState = { ok: false, message: null, error: null };

/** Locale/timezone-stable stamp so SSR and client markup match. */
function formatBrandingUpdatedAt(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return (
    new Intl.DateTimeFormat("en-GB", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
      timeZone: "UTC",
    }).format(date) + " UTC"
  );
}

type LogoSizeField = "logo_header" | "logo_footer" | "logo_cms" | "logo_mark";

type LogoFieldConfig = {
  slot: BrandingLogoSlot;
  label: string;
  help: string;
  appearsOn: string[];
  previewClass: string;
  sizeField?: LogoSizeField;
  /** When true, size is shared with another slot and controls are not rendered here. */
  hideSizeControls?: boolean;
  defaultSize: BrandingLogoSize;
  defaultFreeHeight: number | null;
};

const LOGO_FIELDS: LogoFieldConfig[] = [
  {
    slot: "logo_header_overlay_path",
    label: "Header logo (transparent / overlay)",
    help: "Shown on photo-hero pages before scroll (transparent header). Prefer a light / white logo. Uses the same display size as the solid header logo.",
    appearsOn: ["Home, Tours & Transfers heroes", "Transparent header (before scroll)"],
    previewClass: "bg-slate-900",
    /** Preview uses shared header size; controls live on the solid header slot only. */
    sizeField: "logo_header",
    hideSizeControls: true,
    defaultSize: "md",
    defaultFreeHeight: null,
  },
  {
    slot: "logo_header_path",
    label: "Header logo (with background)",
    help: "Shown after scroll and on solid white headers. Prefer a dark / full-color logo. Display size applies to both header logos.",
    appearsOn: ["Scrolled header", "Solid white header pages"],
    previewClass: "bg-white",
    sizeField: "logo_header",
    defaultSize: "md",
    defaultFreeHeight: null,
  },
  {
    slot: "logo_footer_path",
    label: "Storefront footer logo",
    help: "Logo in the dark website footer. Prefer a light / inverted version.",
    appearsOn: ["Storefront footer"],
    previewClass: "bg-slate-900",
    sizeField: "logo_footer",
    defaultSize: "md",
    defaultFreeHeight: null,
  },
  {
    slot: "logo_cms_path",
    label: "CMS logo",
    help: "Used in the CMS sidebar and staff login screens (login panel auto-inverts for the dark side).",
    appearsOn: ["CMS sidebar", "CMS login (mobile + desktop panel)"],
    previewClass: "bg-white",
    sizeField: "logo_cms",
    defaultSize: "md",
    defaultFreeHeight: null,
  },
  {
    slot: "logo_mark_path",
    label: "Brand mark",
    help: "Square mark used as the Apple touch icon fallback on the public site.",
    appearsOn: ["Apple touch icon (storefront)"],
    previewClass: "bg-slate-50",
    sizeField: "logo_mark",
    defaultSize: "sm",
    defaultFreeHeight: null,
  },
  {
    slot: "favicon_path",
    label: "Favicon",
    help: "Browser tab icon for the public storefront. Prefer a square PNG, SVG, or ICO.",
    appearsOn: ["Browser tab (storefront)"],
    previewClass: "bg-slate-50",
    defaultSize: "sm",
    defaultFreeHeight: null,
  },
];

function pathForSlot(branding: BrandingSettings, slot: BrandingLogoSlot): string {
  switch (slot) {
    case "logo_header_path":
      return branding.logoHeaderPath;
    case "logo_header_overlay_path":
      return branding.logoHeaderOverlayPath;
    case "logo_footer_path":
      return branding.logoFooterPath;
    case "logo_cms_path":
      return branding.logoCmsPath;
    case "logo_mark_path":
      return branding.logoMarkPath;
    case "favicon_path":
      return branding.faviconPath;
  }
}

function sizeForSlot(
  branding: BrandingSettings,
  sizeField: LogoSizeField | undefined,
): { size: BrandingLogoSize; freeHeightPx: number | null } {
  switch (sizeField) {
    case "logo_header":
      return {
        size: branding.logoHeaderSize,
        freeHeightPx: branding.logoHeaderFreeHeightPx,
      };
    case "logo_footer":
      return {
        size: branding.logoFooterSize,
        freeHeightPx: branding.logoFooterFreeHeightPx,
      };
    case "logo_cms":
      return {
        size: branding.logoCmsSize,
        freeHeightPx: branding.logoCmsFreeHeightPx,
      };
    case "logo_mark":
      return {
        size: branding.logoMarkSize,
        freeHeightPx: branding.logoMarkFreeHeightPx,
      };
    default:
      return { size: "md", freeHeightPx: null };
  }
}

function mediaRoleForSlot(slot: BrandingLogoSlot): MediaRole {
  switch (slot) {
    case "favicon_path":
      return "favicon";
    case "logo_mark_path":
      return "mark";
    default:
      return "logo";
  }
}

function defaultPathForSlot(slot: BrandingLogoSlot): string {
  switch (slot) {
    case "logo_header_path":
      return DEFAULT_BRANDING.logoHeaderPath;
    case "logo_header_overlay_path":
      return DEFAULT_BRANDING.logoHeaderOverlayPath;
    case "logo_footer_path":
      return DEFAULT_BRANDING.logoFooterPath;
    case "logo_cms_path":
      return DEFAULT_BRANDING.logoCmsPath;
    case "logo_mark_path":
      return DEFAULT_BRANDING.logoMarkPath;
    case "favicon_path":
      return DEFAULT_BRANDING.faviconPath;
  }
}

function LogoSlotEditor({
  config,
  branding,
  canManage,
  r2Configured,
  onSlotMessage,
}: {
  config: LogoFieldConfig;
  branding: BrandingSettings;
  canManage: boolean;
  r2Configured: boolean;
  onSlotMessage: (state: BrandingMutationState) => void;
}) {
  const router = useRouter();
  const currentPath = pathForSlot(branding, config.slot);
  const defaultPath = defaultPathForSlot(config.slot);
  const isDefault = currentPath.trim() === defaultPath.trim();
  const initialSize = sizeForSlot(branding, config.sizeField);
  const [pathValue, setPathValue] = useState(currentPath);
  const [localPreview, setLocalPreview] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [isClearing, startClearTransition] = useTransition();
  const [sizeValue, setSizeValue] = useState<BrandingLogoSize>(
    initialSize.size || config.defaultSize,
  );
  const [freeHeight, setFreeHeight] = useState(
    String(initialSize.freeHeightPx ?? config.defaultFreeHeight ?? 36),
  );
  const previewUrl = localPreview ?? pathValue;
  const previewHeight = resolveBrandingLogoHeightPx(
    config.sizeField ? sizeValue : "sm",
    config.sizeField && sizeValue === "free"
      ? Number.parseInt(freeHeight, 10) || 36
      : null,
  );

  useEffect(() => {
    setPathValue(currentPath);
    setLocalPreview((prev) => {
      if (prev?.startsWith("blob:")) URL.revokeObjectURL(prev);
      return null;
    });
  }, [currentPath]);

  useEffect(() => {
    return () => {
      if (localPreview?.startsWith("blob:")) URL.revokeObjectURL(localPreview);
    };
  }, [localPreview]);

  const handleClearAndDelete = () => {
    if (!canManage || isDefault || isClearing) return;
    const confirmed = window.confirm(
      `Remove the current ${config.label.toLowerCase()} and restore the default? Uploaded R2 / gallery files are deleted when unused by other slots.`,
    );
    if (!confirmed) return;

    startClearTransition(async () => {
      const result = await clearBrandingLogoSlotAction(config.slot);
      onSlotMessage(result);
      if (result.ok) {
        setPathValue(defaultPath);
        setLocalPreview(null);
        router.refresh();
      }
    });
  };

  return (
    <article className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
      <div className="border-b border-slate-100 bg-slate-50/80 px-4 py-3 sm:px-5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">{config.label}</h3>
            <p className="mt-0.5 text-xs text-slate-500">{config.help}</p>
          </div>
          <span
            className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
              isDefault
                ? "bg-slate-200 text-slate-600"
                : "bg-emerald-100 text-emerald-800"
            }`}
          >
            {isDefault ? "Default asset" : "Custom upload"}
          </span>
        </div>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {config.appearsOn.map((place) => (
            <span
              key={place}
              className="rounded-md bg-white px-2 py-0.5 text-[11px] font-medium text-slate-600 ring-1 ring-slate-200"
            >
              {place}
            </span>
          ))}
        </div>
      </div>

      <div className="flex flex-col gap-4 p-4 sm:flex-row sm:p-5">
        <div
          className={`flex min-h-[7rem] w-full shrink-0 items-center justify-center rounded-xl border border-dashed border-slate-200 px-4 sm:w-52 ${config.previewClass}`}
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- branding preview may be blob/R2/local */}
          <img
            src={previewUrl}
            alt={`${config.label} preview`}
            className="w-auto object-contain"
            style={{ height: `${previewHeight}px`, maxHeight: "72px" }}
          />
        </div>

        <div className="min-w-0 flex-1 space-y-3">
          <input type="hidden" name={config.slot} value={pathValue} />

          {config.sizeField && !config.hideSizeControls ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor={`${config.sizeField}_size`}
                  className="mb-1 block text-xs font-medium text-slate-700"
                >
                  Display size
                </label>
                <select
                  id={`${config.sizeField}_size`}
                  name={`${config.sizeField}_size`}
                  value={sizeValue}
                  disabled={!canManage}
                  onChange={(event) =>
                    setSizeValue(event.target.value as BrandingLogoSize)
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 shadow-xs outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 disabled:bg-slate-50"
                >
                  {BRANDING_LOGO_SIZE_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label} ({option.hint})
                    </option>
                  ))}
                </select>
              </div>
              {sizeValue === "free" ? (
                <div>
                  <label
                    htmlFor={`${config.sizeField}_free_height_px`}
                    className="mb-1 block text-xs font-medium text-slate-700"
                  >
                    Free height (px)
                  </label>
                  <input
                    id={`${config.sizeField}_free_height_px`}
                    name={`${config.sizeField}_free_height_px`}
                    type="number"
                    min={16}
                    max={120}
                    value={freeHeight}
                    disabled={!canManage}
                    onChange={(event) => setFreeHeight(event.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 shadow-xs outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 disabled:bg-slate-50"
                  />
                </div>
              ) : (
                <input type="hidden" name={`${config.sizeField}_free_height_px`} value="" />
              )}
            </div>
          ) : null}

          <div>
            <label
              htmlFor={`upload_${config.slot}`}
              className="mb-1 block text-xs font-medium text-slate-700"
            >
              Upload file
            </label>
            <input
              id={`upload_${config.slot}`}
              name={`upload_${config.slot}`}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/svg+xml,image/x-icon,.ico"
              disabled={!canManage || isClearing || !r2Configured}
              onChange={(event) => {
                const file = event.target.files?.[0];
                setLocalPreview((prev) => {
                  if (prev?.startsWith("blob:")) URL.revokeObjectURL(prev);
                  return file ? URL.createObjectURL(file) : null;
                });
              }}
              className="block w-full text-xs text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-slate-100 file:px-3 file:py-2 file:text-xs file:font-semibold file:text-slate-700 hover:file:bg-slate-200"
            />
            <p className="mt-1 text-[11px] text-slate-400">
              PNG, JPG, WEBP, SVG, or ICO · max 2 MB · saved to R2 Media Gallery on Save
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={!canManage || isClearing || !r2Configured}
              onClick={() => setPickerOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
            >
              <MaterialIcon name="photo_library" className="text-[16px]" />
              Choose from gallery
            </button>

            <button
              type="button"
              disabled={!canManage || isDefault || isClearing}
              onClick={handleClearAndDelete}
              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-60"
            >
              <MaterialIcon name="delete" className="text-[16px]" />
              {isClearing ? "Deleting…" : "Delete & restore default"}
            </button>
          </div>

          <p className="truncate font-mono text-[11px] text-slate-400" title={pathValue}>
            {pathValue}
          </p>
        </div>
      </div>

      <MediaPicker
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        mode="single"
        title={`Select ${config.label}`}
        initialCategory="branding"
        uploadCategory="branding"
        uploadMediaRole={mediaRoleForSlot(config.slot)}
        maxUploadBytes={2 * 1024 * 1024}
        allowedMimeTypes={[
          "image/png",
          "image/jpeg",
          "image/webp",
          "image/svg+xml",
          "image/x-icon",
          "image/vnd.microsoft.icon",
        ]}
        onSelect={(selection) => {
          if (selection.mode !== "single" || !selection.media) return;
          setPathValue(selection.media.publicUrl);
          setLocalPreview((prev) => {
            if (prev?.startsWith("blob:")) URL.revokeObjectURL(prev);
            return selection.media!.publicUrl;
          });
        }}
      />
    </article>
  );
}

export function BrandingSettingsClient({
  branding,
  canManage,
  migrationPending,
  r2Configured,
  r2Missing,
}: BrandingSettingsClientProps) {
  const router = useRouter();
  const [slotState, setSlotState] = useState<BrandingMutationState | null>(null);
  const [state, formAction, isPending] = useActionState(
    updateBrandingSettingsAction,
    INITIAL_STATE,
  );

  useEffect(() => {
    if (state.ok) {
      setSlotState(null);
      router.refresh();
    }
  }, [state.ok, state.message, router]);

  const feedback = slotState ?? state;
  const formKey = `${branding.updatedAt ?? "new"}:${branding.brandName}`;

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-blue-600">
              CMS Content
            </p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">Branding</h1>
            <p className="mt-1 max-w-2xl text-sm text-slate-600">
              Set brand identity and logos for the storefront and CMS. Each logo card shows exactly
              where it appears. Upload to Cloudflare R2, then click Save branding.
            </p>
          </div>
          {branding.updatedAt ? (
            <p className="shrink-0 text-xs text-slate-500">
              Last updated{" "}
              <time dateTime={branding.updatedAt}>
                {formatBrandingUpdatedAt(branding.updatedAt)}
              </time>
            </p>
          ) : null}
        </div>
      </section>

      {migrationPending ? (
        <div
          role="status"
          className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800"
        >
          <MaterialIcon name="info" className="mt-0.5 shrink-0 text-[20px] text-amber-600" />
          <div>
            <p className="font-semibold">Branding schema not ready</p>
            <p className="mt-0.5 text-xs text-amber-700">
              Apply <code className="font-mono">database-ngk-patch.sql</code> in the Supabase SQL
              Editor so branding settings can persist.
            </p>
          </div>
        </div>
      ) : null}

      {!r2Configured ? (
        <div
          role="status"
          className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800"
        >
          <MaterialIcon name="cloud_off" className="mt-0.5 shrink-0 text-[20px] text-amber-600" />
          <div>
            <p className="font-semibold">Cloudflare R2 is not configured in this runtime</p>
            <p className="mt-0.5 text-xs text-amber-700">
              Logo uploads need{" "}
              <code className="font-mono">{r2Missing.join(", ") || "R2_*"}</code>. For local
              development put them in <code className="font-mono">.env.local</code> and restart{" "}
              <code className="font-mono">npm run dev</code>. Vercel vars only apply after redeploy.
              See{" "}
              <Link
                href="/cmsadmin/dashboard/settings/media-storage"
                className="font-semibold underline underline-offset-2"
              >
                Media storage settings
              </Link>
              .
            </p>
          </div>
        </div>
      ) : null}

      {!canManage ? (
        <div
          role="status"
          className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600"
        >
          You can view branding settings, but saving requires{" "}
          <code className="font-mono text-xs">cms.branding.manage</code> or{" "}
          <code className="font-mono text-xs">cms.content.manage</code>.
        </div>
      ) : null}

      <form key={formKey} action={formAction} className="space-y-6">
        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
          <h2 className="text-base font-semibold text-slate-900">Brand identity</h2>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <label htmlFor="brand_name" className="mb-1.5 block text-xs font-medium text-slate-700">
                Brand name
              </label>
              <input
                id="brand_name"
                name="brand_name"
                type="text"
                required
                maxLength={80}
                defaultValue={branding.brandName}
                disabled={!canManage}
                className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm text-slate-900 shadow-xs outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 disabled:bg-slate-50"
              />
            </div>
            <div>
              <label
                htmlFor="brand_domain"
                className="mb-1.5 block text-xs font-medium text-slate-700"
              >
                Brand domain
              </label>
              <input
                id="brand_domain"
                name="brand_domain"
                type="text"
                required
                maxLength={120}
                defaultValue={branding.brandDomain}
                disabled={!canManage}
                placeholder="ngktours.com"
                className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm text-slate-900 shadow-xs outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 disabled:bg-slate-50"
              />
            </div>
            <div className="md:col-span-2">
              <label
                htmlFor="brand_tagline"
                className="mb-1.5 block text-xs font-medium text-slate-700"
              >
                Tagline
              </label>
              <textarea
                id="brand_tagline"
                name="brand_tagline"
                rows={3}
                maxLength={280}
                defaultValue={branding.brandTagline}
                disabled={!canManage}
                className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm text-slate-900 shadow-xs outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 disabled:bg-slate-50"
              />
            </div>
          </div>
        </section>

        <section className="space-y-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Logos & icons</h2>
            <p className="mt-1 text-sm text-slate-500">
              Upload or pick from the Media Gallery, set Small / Medium / Large / Free size, then
              Save. Header logo shows on the public site; CMS logo shows in the admin sidebar and
              login; footer logo on the dark storefront footer.
            </p>
          </div>
          <div className="space-y-4">
            {LOGO_FIELDS.map((config) => (
              <LogoSlotEditor
                key={`${config.slot}:${pathForSlot(branding, config.slot)}`}
                config={config}
                branding={branding}
                canManage={canManage}
                r2Configured={r2Configured}
                onSlotMessage={setSlotState}
              />
            ))}
          </div>
        </section>

        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
          <h2 className="text-base font-semibold text-slate-900">Support contact</h2>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <label
                htmlFor="support_email"
                className="mb-1.5 block text-xs font-medium text-slate-700"
              >
                Support email
              </label>
              <input
                id="support_email"
                name="support_email"
                type="email"
                required
                defaultValue={branding.supportEmail}
                disabled={!canManage}
                className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm text-slate-900 shadow-xs outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 disabled:bg-slate-50"
              />
            </div>
            <div>
              <label
                htmlFor="support_phone"
                className="mb-1.5 block text-xs font-medium text-slate-700"
              >
                Support phone
              </label>
              <input
                id="support_phone"
                name="support_phone"
                type="text"
                required
                defaultValue={branding.supportPhone}
                disabled={!canManage}
                className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm text-slate-900 shadow-xs outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 disabled:bg-slate-50"
              />
            </div>
            <div className="md:col-span-2">
              <label
                htmlFor="support_address"
                className="mb-1.5 block text-xs font-medium text-slate-700"
              >
                Support address
              </label>
              <input
                id="support_address"
                name="support_address"
                type="text"
                maxLength={240}
                defaultValue={branding.supportAddress}
                disabled={!canManage}
                className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm text-slate-900 shadow-xs outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 disabled:bg-slate-50"
              />
            </div>
            <div className="md:col-span-2">
              <label
                htmlFor="copyright_text"
                className="mb-1.5 block text-xs font-medium text-slate-700"
              >
                Copyright line
              </label>
              <input
                id="copyright_text"
                name="copyright_text"
                type="text"
                maxLength={160}
                defaultValue={branding.copyrightText}
                disabled={!canManage}
                className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm text-slate-900 shadow-xs outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 disabled:bg-slate-50"
              />
            </div>
          </div>
        </section>

        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
          <h2 className="text-base font-semibold text-slate-900">Social links</h2>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {(
              [
                ["social_facebook_url", "Facebook URL", branding.socialFacebookUrl],
                ["social_instagram_url", "Instagram URL", branding.socialInstagramUrl],
                ["social_twitter_url", "X / Twitter URL", branding.socialTwitterUrl],
                ["social_youtube_url", "YouTube URL", branding.socialYoutubeUrl],
                ["social_linkedin_url", "LinkedIn URL", branding.socialLinkedinUrl],
              ] as const
            ).map(([name, label, value]) => (
              <div key={name}>
                <label htmlFor={name} className="mb-1.5 block text-xs font-medium text-slate-700">
                  {label}
                </label>
                <input
                  id={name}
                  name={name}
                  type="url"
                  placeholder="https://"
                  defaultValue={value}
                  disabled={!canManage}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm text-slate-900 shadow-xs outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 disabled:bg-slate-50"
                />
              </div>
            ))}
          </div>
        </section>

        {(feedback.error || feedback.message) && (
          <div
            role="status"
            className={`rounded-xl border px-4 py-3 text-sm ${
              feedback.ok
                ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                : "border-rose-200 bg-rose-50 text-rose-800"
            }`}
          >
            {feedback.ok ? feedback.message : feedback.error}
          </div>
        )}

        <div className="sticky bottom-3 z-10 flex items-center justify-end gap-3 rounded-xl border border-slate-200 bg-white/95 px-4 py-3 shadow-lg backdrop-blur">
          <p className="me-auto hidden text-xs text-slate-500 sm:block">
            Changes apply to storefront header/footer and CMS chrome after save.
          </p>
          <button
            type="submit"
            disabled={!canManage || isPending || migrationPending}
            className="inline-flex items-center gap-2 rounded-lg bg-[#161950] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#1f2470] focus:outline-none focus:ring-2 focus:ring-blue-300 disabled:cursor-not-allowed disabled:opacity-60"
          >
            <MaterialIcon name="save" className="text-[18px]" />
            <span>{isPending ? "Saving…" : "Save branding"}</span>
          </button>
        </div>
      </form>
    </div>
  );
}
