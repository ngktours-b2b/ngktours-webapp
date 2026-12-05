"use client";

import Image from "next/image";
import { useActionState, useState } from "react";
import {
  updateBrandingSettingsAction,
  type BrandingMutationState,
} from "@/app/cmsadmin/dashboard/content/branding/actions";
import { MediaPicker } from "@/components/cms/MediaPicker";
import { MaterialIcon } from "@/components/ui/MaterialIcon";
import type { BrandingLogoSlot, BrandingSettings } from "@/types/branding";
import type { MediaRole } from "@/types/media";

type BrandingSettingsClientProps = {
  branding: BrandingSettings;
  canManage: boolean;
  migrationPending: boolean;
};

const INITIAL_STATE: BrandingMutationState = { ok: false, message: null, error: null };

type LogoFieldConfig = {
  slot: BrandingLogoSlot;
  label: string;
  help: string;
  previewClass: string;
};

const LOGO_FIELDS: LogoFieldConfig[] = [
  {
    slot: "logo_header_path",
    label: "Website header logo",
    help: "Used in the public storefront header on light backgrounds.",
    previewClass: "bg-white",
  },
  {
    slot: "logo_footer_path",
    label: "Website footer logo",
    help: "Used in the public storefront footer (prefer inverted/light artwork).",
    previewClass: "bg-slate-900",
  },
  {
    slot: "logo_cms_path",
    label: "CMS admin logo",
    help: "Shown in the CMS sidebar and staff login screens.",
    previewClass: "bg-white",
  },
  {
    slot: "logo_mark_path",
    label: "Brand mark",
    help: "Compact mark for compact UI contexts and social previews.",
    previewClass: "bg-slate-50",
  },
  {
    slot: "favicon_path",
    label: "Favicon / app icon source",
    help: "Preferred square mark used as the browser/app icon source path.",
    previewClass: "bg-slate-50",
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

function LogoSlotEditor({
  config,
  branding,
  canManage,
}: {
  config: LogoFieldConfig;
  branding: BrandingSettings;
  canManage: boolean;
}) {
  const currentPath = pathForSlot(branding, config.slot);
  const [pathValue, setPathValue] = useState(currentPath);
  const [localPreview, setLocalPreview] = useState<string | null>(null);
  const [resetChecked, setResetChecked] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const previewUrl = localPreview ?? pathValue;

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
      <div className="flex flex-col gap-4 sm:flex-row">
        <div
          className={`flex h-24 w-full shrink-0 items-center justify-center rounded-lg border border-slate-200 px-4 sm:w-48 ${config.previewClass}`}
        >
          <Image
            src={previewUrl}
            alt={`${config.label} preview`}
            width={160}
            height={40}
            className="max-h-12 w-auto object-contain"
            unoptimized
          />
        </div>

        <div className="min-w-0 flex-1 space-y-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">{config.label}</h3>
            <p className="mt-0.5 text-xs text-slate-500">{config.help}</p>
          </div>

          <input type="hidden" name={config.slot} value={pathValue} />

          <div>
            <label
              htmlFor={`upload_${config.slot}`}
              className="mb-1 block text-xs font-medium text-slate-700"
            >
              Upload new file
            </label>
            <input
              id={`upload_${config.slot}`}
              name={`upload_${config.slot}`}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/svg+xml,image/x-icon,.ico"
              disabled={!canManage || resetChecked}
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

          <button
            type="button"
            disabled={!canManage || resetChecked}
            onClick={() => setPickerOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
          >
            <MaterialIcon name="photo_library" className="text-[16px]" />
            Choose from media gallery
          </button>

          <label className="inline-flex items-center gap-2 text-xs text-slate-600">
            <input
              type="checkbox"
              name={`reset_${config.slot}`}
              value="1"
              checked={resetChecked}
              disabled={!canManage}
              onChange={(event) => {
                setResetChecked(event.target.checked);
                if (event.target.checked) {
                  setLocalPreview(null);
                  setPathValue(currentPath);
                }
              }}
              className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
            />
            Reset to default asset on save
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
  const [state, formAction, isPending] = useActionState(
    updateBrandingSettingsAction,
    INITIAL_STATE,
  );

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
              Changes apply across the public website header/footer and CMS chrome.
            </p>
          </div>
          {branding.updatedAt ? (
            <p className="text-xs text-slate-500">
              Last updated{" "}
              <time dateTime={branding.updatedAt}>
                {new Date(branding.updatedAt).toLocaleString()}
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
              <code className="font-mono">database-ngk.sql</code> in the Supabase SQL Editor to
              activate branding persistence, permission seeding, and the logo storage bucket. Until
              then, defaults from <code className="font-mono">src/lib/brand.ts</code> are shown.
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
              Upload PNG, JPG, WEBP, SVG, or ICO files up to 2 MB. Leave the upload empty to keep the
              current asset.
            </p>
          </div>
          <div className="space-y-4">
            {LOGO_FIELDS.map((config) => (
              <LogoSlotEditor
                key={`${config.slot}:${pathForSlot(branding, config.slot)}`}
                config={config}
                branding={branding}
                canManage={canManage}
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

        {(state.error || state.message) && (
          <div
            role="status"
            className={`rounded-xl border px-4 py-3 text-sm ${
              state.ok
                ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                : "border-rose-200 bg-rose-50 text-rose-800"
            }`}
          >
            {state.ok ? state.message : state.error}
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
