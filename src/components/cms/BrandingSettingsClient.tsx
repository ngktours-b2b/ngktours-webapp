"use client";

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
import { BRANDING_LOGO_SIZE_OPTIONS } from "@/lib/cms/branding-logo";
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
  previewClass: string;
  sizeField?: LogoSizeField;
  defaultSize: BrandingLogoSize;
  defaultFreeHeight: number | null;
};

const LOGO_FIELDS: LogoFieldConfig[] = [
  {
    slot: "logo_header_path",
    label: "Storefront header logo",
    help: "Public website header (home, tours, cart, etc.). This is the main storefront logo.",
    previewClass: "bg-white",
    sizeField: "logo_header",
    defaultSize: "md",
    defaultFreeHeight: null,
  },
  {
    slot: "logo_footer_path",
    label: "Storefront footer logo",
    help: "Public website footer. Prefer inverted/light artwork for dark footer backgrounds.",
    previewClass: "bg-slate-900",
    sizeField: "logo_footer",
    defaultSize: "md",
    defaultFreeHeight: null,
  },
  {
    slot: "logo_cms_path",
    label: "CMS header / sidebar logo",
    help: "CMS dashboard sidebar and staff login chrome.",
    previewClass: "bg-white",
    sizeField: "logo_cms",
    defaultSize: "md",
    defaultFreeHeight: null,
  },
  {
    slot: "logo_mark_path",
    label: "Brand mark / compact icon",
    help: "Compact square mark for compact UI and Apple touch icon fallbacks.",
    previewClass: "bg-slate-50",
    sizeField: "logo_mark",
    defaultSize: "sm",
    defaultFreeHeight: null,
  },
  {
    slot: "favicon_path",
    label: "Browser favicon / app icon",
    help: "Browser tab icon for the storefront. Prefer a square PNG/SVG/ICO.",
    previewClass: "bg-slate-50",
    defaultSize: "sm",
    defaultFreeHeight: null,
  },
];

function pathForSlot(branding: BrandingSettings, slot: BrandingLogoSlot): string {
  switch (slot) {
    case "logo_header_path":
      return branding.logoHeaderPath;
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
  onSlotMessage,
}: {
  config: LogoFieldConfig;
  branding: BrandingSettings;
  canManage: boolean;
  onSlotMessage: (state: BrandingMutationState) => void;
}) {
  const router = useRouter();
  const currentPath = pathForSlot(branding, config.slot);
  const defaultPath = defaultPathForSlot(config.slot);
  const isDefault = currentPath.trim() === defaultPath.trim();
  const initialSize = sizeForSlot(branding, config.sizeField);
  const [pathValue, setPathValue] = useState(currentPath);
  const [localPreview, setLocalPreview] = useState<string | null>(null);
  const [resetChecked, setResetChecked] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [isClearing, startClearTransition] = useTransition();
  const [sizeValue, setSizeValue] = useState<BrandingLogoSize>(
    initialSize.size || config.defaultSize,
  );
  const [freeHeight, setFreeHeight] = useState(
    String(initialSize.freeHeightPx ?? config.defaultFreeHeight ?? 36),
  );
  const previewUrl = resetChecked ? defaultPath : (localPreview ?? pathValue);

  useEffect(() => {
    setPathValue(currentPath);
    setLocalPreview(null);
    setResetChecked(false);
  }, [currentPath]);

  const handleClearAndDelete = () => {
    if (!canManage || isDefault || isClearing) return;
    const confirmed = window.confirm(
      `Delete the current ${config.label.toLowerCase()} and restore the default asset? This also removes the uploaded image from R2 / Media Gallery when it is not used by another logo slot.`,
    );
    if (!confirmed) return;

    startClearTransition(async () => {
      const result = await clearBrandingLogoSlotAction(config.slot);
      onSlotMessage(result);
      if (result.ok) {
        setPathValue(defaultPath);
        setLocalPreview(null);
        setResetChecked(false);
        router.refresh();
      }
    });
  };

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
      <div className="flex flex-col gap-4 sm:flex-row">
        <div
          className={`flex h-24 w-full shrink-0 items-center justify-center rounded-lg border border-slate-200 px-4 sm:w-48 ${config.previewClass}`}
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- branding preview may be blob/R2/local */}
          <img
            src={previewUrl}
            alt={`${config.label} preview`}
            className="max-h-12 w-auto object-contain"
          />
        </div>

        <div className="min-w-0 flex-1 space-y-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">{config.label}</h3>
            <p className="mt-0.5 text-xs text-slate-500">{config.help}</p>
          </div>

          <input type="hidden" name={config.slot} value={pathValue} />

          {config.sizeField ? (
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
              Upload new file (saved to R2 Media Gallery)
            </label>
            <input
              id={`upload_${config.slot}`}
              name={`upload_${config.slot}`}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/svg+xml,image/x-icon,.ico"
              disabled={!canManage || resetChecked || isClearing}
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (!file) {
                  setLocalPreview(null);
                  return;
                }
                setLocalPreview(URL.createObjectURL(file));
                setResetChecked(false);
              }}
              className="block w-full text-xs text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-slate-100 file:px-3 file:py-2 file:text-xs file:font-semibold file:text-slate-700 hover:file:bg-slate-200"
            />
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={!canManage || resetChecked || isClearing}
              onClick={() => setPickerOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
            >
              <MaterialIcon name="photo_library" className="text-[16px]" />
              Choose from media gallery
            </button>

            <button
              type="button"
              disabled={!canManage || isDefault || isClearing}
              onClick={handleClearAndDelete}
              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-60"
            >
              <MaterialIcon name="delete" className="text-[16px]" />
              {isClearing ? "Deleting…" : "Delete current image"}
            </button>
          </div>

          <label className="inline-flex items-center gap-2 text-xs text-slate-600">
            <input
              type="checkbox"
              name={`reset_${config.slot}`}
              value="1"
              checked={resetChecked}
              disabled={!canManage || isClearing}
              onChange={(event) => {
                setResetChecked(event.target.checked);
                if (event.target.checked) {
                  setLocalPreview(null);
                }
              }}
              className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
            />
            Reset to default asset on save (also deletes previous upload)
          </label>

          <p className="truncate font-mono text-[11px] text-slate-400" title={pathValue}>
            Current: {pathValue}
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
          setLocalPreview(selection.media.publicUrl);
          setResetChecked(false);
        }}
      />
    </div>
  );
}

export function BrandingSettingsClient({
  branding,
  canManage,
  migrationPending,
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

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-blue-600">
              CMS Content
            </p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">Branding</h1>
            <p className="mt-1 max-w-2xl text-sm text-slate-600">
              Manage brand identity, storefront and CMS logos, support contacts, and social links.
              Logo uploads go to Cloudflare R2 and appear in Media Gallery under Branding.
            </p>
          </div>
          {branding.updatedAt ? (
            <p className="text-xs text-slate-500">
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
            <p className="font-semibold">Branding Schema Pending in Supabase</p>
            <p className="mt-0.5 text-xs text-amber-700">
              Run the CMS Branding Settings section from{" "}
              <code className="font-mono">database-ngk.sql</code> (or the latest{" "}
              <code className="font-mono">database-ngk-patch.sql</code>) in the Supabase SQL Editor
              to activate branding persistence and permission seeding. Logo files upload to
              Cloudflare R2 (not Supabase Storage). Until then, defaults from{" "}
              <code className="font-mono">src/lib/brand.ts</code> are shown.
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

      <form action={formAction} className="space-y-6">
        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
          <h2 className="text-base font-semibold text-slate-900">Brand identity</h2>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="md:col-span-1">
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
              Separate assets for storefront header/footer, CMS chrome, mark, and favicon. Choose
              Small / Medium / Large / Free size per logo. Upload PNG, JPG, WEBP, SVG, or ICO up to
              2 MB — files are stored in R2 and listed in Media Gallery. Use Delete to clear a slot
              and remove the uploaded image.
            </p>
          </div>
          <div className="space-y-4">
            {LOGO_FIELDS.map((config) => (
              <LogoSlotEditor
                key={`${config.slot}:${pathForSlot(branding, config.slot)}`}
                config={config}
                branding={branding}
                canManage={canManage}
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

        <div className="flex items-center justify-end gap-3">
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
