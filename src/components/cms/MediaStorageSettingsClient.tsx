"use client";

import { useActionState, useState, useTransition } from "react";
import {
  refreshMediaStorageStatusAction,
  saveMediaStorageSettingsAction,
  testMediaStorageConnectionAction,
  validatePublicMediaUrlAction,
  type StorageSettingsMutationState,
} from "@/app/cmsadmin/dashboard/settings/media-storage/actions";
import { MaterialIcon } from "@/components/ui/MaterialIcon";
import type {
  MediaLibraryStats,
  MediaStorageEnvStatus,
  MediaStorageOperationalSettings,
} from "@/types/media";
import "@/styles/pages/cms/media.css";

type Props = {
  envStatus: MediaStorageEnvStatus;
  settings: MediaStorageOperationalSettings;
  stats: MediaLibraryStats;
  migrationPending: boolean;
  canManage: boolean;
};

const INITIAL: StorageSettingsMutationState = {
  ok: false,
  message: null,
  error: null,
};

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function StatusPill({ ok, label }: { ok: boolean | null; label: string }) {
  const tone =
    ok === true
      ? "bg-emerald-50 text-emerald-700"
      : ok === false
        ? "bg-rose-50 text-rose-700"
        : "bg-slate-100 text-slate-600";
  return (
    <span className={`inline-flex rounded-md px-2 py-0.5 text-xs font-semibold ${tone}`}>
      {label}
    </span>
  );
}

export function MediaStorageSettingsClient({
  envStatus: initialEnv,
  settings: initialSettings,
  stats: initialStats,
  migrationPending,
  canManage,
}: Props) {
  const [saveState, saveAction, savePending] = useActionState(
    saveMediaStorageSettingsAction,
    INITIAL,
  );
  const [actionState, setActionState] = useState<StorageSettingsMutationState>(INITIAL);
  const [isPending, startTransition] = useTransition();

  const envStatus = actionState.envStatus ?? saveState.envStatus ?? initialEnv;
  const settings = actionState.settings ?? saveState.settings ?? initialSettings;
  const stats = actionState.stats ?? saveState.stats ?? initialStats;
  const feedback = actionState.message || actionState.error || saveState.message || saveState.error;
  const feedbackOk = Boolean(
    (actionState.message && !actionState.error) || (saveState.message && !saveState.error),
  );

  const runAction = (
    action: () => Promise<StorageSettingsMutationState>,
  ) => {
    startTransition(async () => {
      const result = await action();
      setActionState(result);
    });
  };

  return (
    <div className="cms-media-page">
      <div>
        <h1 className="text-xl font-semibold text-slate-900">Storage Settings</h1>
        <p className="mt-1 text-sm text-slate-500">
          Cloudflare R2 credentials are environment-managed. Operational limits and connection
          health are managed here.
        </p>
      </div>

      {migrationPending ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Media storage SQL may not be applied yet. Run the Migration 10 section from{" "}
          <code className="font-mono text-xs">database-ngk.sql</code> in the Supabase SQL Editor.
        </div>
      ) : null}

      {!envStatus.configured ? (
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-4 text-sm text-slate-700 shadow-xs">
          <p className="font-semibold text-slate-900">Environment variables required</p>
          <p className="mt-1 text-slate-600">
            Add these server-only variables to <code className="font-mono text-xs">.env.local</code>{" "}
            and Vercel:
          </p>
          <pre className="mt-3 overflow-x-auto rounded-lg bg-slate-950 p-3 text-xs text-slate-100">
{`R2_ACCOUNT_ID=
R2_ACCESS_KEY_ID=
R2_SECRET_ACCESS_KEY=
R2_BUCKET_NAME=ngk-media
R2_PUBLIC_URL=https://media.ngktours.com
R2_ENDPOINT=https://<ACCOUNT_ID>.r2.cloudflarestorage.com`}
          </pre>
        </div>
      ) : null}

      {(feedback || saveState.error || saveState.message) && (
        <div
          className={`rounded-xl border px-4 py-3 text-sm ${
            feedbackOk
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-rose-200 bg-rose-50 text-rose-800"
          }`}
        >
          {feedback}
        </div>
      )}

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-slate-900">Provider configuration</h2>
          <StatusPill
            ok={envStatus.configured}
            label={envStatus.configured ? "Credentials configured" : "Credentials missing"}
          />
        </div>

        <dl className="grid gap-3 sm:grid-cols-2">
          {[
            ["Provider", envStatus.provider],
            ["Account ID", envStatus.accountIdConfigured ? "Configured" : "Missing"],
            ["Access Key ID", envStatus.maskedAccessKeyId ?? "Missing"],
            ["Secret Access Key", envStatus.secretAccessKeyConfigured ? "Configured (never displayed)" : "Missing"],
            ["Bucket Name", envStatus.bucketName ?? "—"],
            ["S3 API Endpoint", envStatus.endpoint ?? "—"],
            ["Public Media Domain", envStatus.publicUrl ?? "—"],
            ["Default Visibility", envStatus.defaultVisibility],
          ].map(([label, value]) => (
            <div key={label} className="rounded-lg border border-slate-100 bg-slate-50 px-3 py-2">
              <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                {label}
              </dt>
              <dd className="mt-1 break-all text-sm text-slate-900">{value}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <h2 className="mb-4 text-sm font-semibold text-slate-900">Storage information</h2>
        <div className="cms-media-stat-grid">
          {[
            ["Bucket", envStatus.bucketName ?? "—"],
            [
              "Connection",
              settings.lastConnectionTestOk === true
                ? "Last test succeeded"
                : settings.lastConnectionTestOk === false
                  ? "Last test failed"
                  : "Not tested",
            ],
            ["Media records", String(stats.totalRecords)],
            ["Tracked size", formatBytes(stats.totalBytes)],
            ["Images", String(stats.imageCount)],
            ["Public domain", envStatus.publicUrl ?? "—"],
            [
              "Last connection test",
              settings.lastConnectionTestAt
                ? new Date(settings.lastConnectionTestAt).toLocaleString()
                : "—",
            ],
            [
              "Last upload",
              settings.lastUploadAt
                ? new Date(settings.lastUploadAt).toLocaleString()
                : "—",
            ],
          ].map(([label, value]) => (
            <div key={label} className="rounded-lg border border-slate-100 bg-slate-50 px-3 py-3">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                {label}
              </p>
              <p className="mt-1 text-sm font-medium text-slate-900">{value}</p>
            </div>
          ))}
        </div>
        <p className="mt-3 text-xs text-slate-500">
          Totals are approximate and derived from database media metadata ({stats.source}), not
          live Cloudflare billing usage.
        </p>
        {settings.lastConnectionTestMessage ? (
          <p className="mt-2 text-xs text-slate-600">{settings.lastConnectionTestMessage}</p>
        ) : null}
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <h2 className="mb-4 text-sm font-semibold text-slate-900">Operational settings</h2>
        <form action={saveAction} className="space-y-4">
          <div>
            <label htmlFor="max_upload_bytes" className="mb-1 block text-xs font-medium text-slate-700">
              Upload size limit (bytes)
            </label>
            <input
              id="max_upload_bytes"
              name="max_upload_bytes"
              type="number"
              min={102400}
              max={52428800}
              defaultValue={settings.maxUploadBytes}
              disabled={!canManage || savePending}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <p className="mt-1 text-xs text-slate-500">
              Current: {formatBytes(settings.maxUploadBytes)} (100 KB – 50 MB)
            </p>
          </div>

          <div>
            <label
              htmlFor="allowed_mime_types"
              className="mb-1 block text-xs font-medium text-slate-700"
            >
              Allowed file types (MIME, comma or newline separated)
            </label>
            <textarea
              id="allowed_mime_types"
              name="allowed_mime_types"
              rows={4}
              defaultValue={settings.allowedMimeTypes.join("\n")}
              disabled={!canManage || savePending}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs"
            />
          </div>

          <div className="cms-media-toolbar">
            <button
              type="submit"
              disabled={!canManage || savePending || isPending}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#161950] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#1f2468] disabled:opacity-60"
            >
              <MaterialIcon name="save" className="text-[16px]" />
              Save operational settings
            </button>

            <button
              type="button"
              disabled={!canManage || isPending}
              onClick={() => runAction(testMediaStorageConnectionAction)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
            >
              <MaterialIcon name="wifi_tethering" className="text-[16px]" />
              Test connection
            </button>

            <button
              type="button"
              disabled={!canManage || isPending}
              onClick={() => runAction(validatePublicMediaUrlAction)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
            >
              <MaterialIcon name="link" className="text-[16px]" />
              Validate public URL
            </button>

            <button
              type="button"
              disabled={!canManage || isPending}
              onClick={() => runAction(refreshMediaStorageStatusAction)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
            >
              <MaterialIcon name="refresh" className="text-[16px]" />
              Refresh status
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
