"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import {
  refreshUpstashSettingsAction,
  testUpstashConnectionAction,
  type UpstashSettingsActionState,
} from "@/app/cmsadmin/dashboard/settings/upstash/actions";
import { MaterialIcon } from "@/components/ui/MaterialIcon";
import type {
  UpstashConnectionTestResult,
  UpstashEnvStatus,
} from "@/types/upstash";

type Props = {
  envStatus: UpstashEnvStatus;
  initialTest: UpstashConnectionTestResult | null;
  canManage: boolean;
};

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

function BoolRow({
  label,
  ok,
  detail,
}: {
  label: string;
  ok: boolean;
  detail?: string;
}) {
  return (
    <div className="flex items-start justify-between gap-3 border-b border-slate-100 py-3 last:border-0">
      <div>
        <p className="text-sm font-medium text-slate-800">{label}</p>
        {detail ? <p className="mt-0.5 text-xs text-slate-500">{detail}</p> : null}
      </div>
      <StatusPill ok={ok} label={ok ? "Ready" : "Missing"} />
    </div>
  );
}

export function UpstashSettingsClient({
  envStatus: initialEnv,
  initialTest,
  canManage,
}: Props) {
  const [state, setState] = useState<UpstashSettingsActionState>({
    ok: initialTest?.ok ?? false,
    message: initialTest?.ok ? initialTest.message : null,
    error: initialTest && !initialTest.ok ? initialTest.message : null,
    envStatus: initialEnv,
    test: initialTest ?? undefined,
  });
  const [isPending, startTransition] = useTransition();

  const envStatus = state.envStatus ?? initialEnv;
  const test = state.test ?? initialTest;
  const feedback = state.message || state.error;
  const feedbackOk = Boolean(state.message && !state.error);

  const run = (action: () => Promise<UpstashSettingsActionState>) => {
    startTransition(async () => {
      const result = await action();
      setState(result);
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Upstash Redis</h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-500">
            Distributed rate limiting for CMS media mutations and shared auth counters.
            Credentials are environment-managed — this page only shows status and runs a
            connection test.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={!canManage || isPending}
            onClick={() => run(refreshUpstashSettingsAction)}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
          >
            <MaterialIcon name="refresh" className="!text-[18px]" />
            Refresh
          </button>
          <button
            type="button"
            disabled={!canManage || isPending}
            onClick={() => run(testUpstashConnectionAction)}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-3 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-60"
          >
            <MaterialIcon name="cable" className="!text-[18px]" />
            {isPending ? "Testing…" : "Test Upstash connection"}
          </button>
        </div>
      </div>

      {feedback ? (
        <div
          className={`rounded-xl border px-4 py-3 text-sm ${
            feedbackOk
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : "border-rose-200 bg-rose-50 text-rose-900"
          }`}
        >
          {feedback}
        </div>
      ) : null}

      {!envStatus.configured ? (
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-4 text-sm text-slate-700 shadow-xs">
          <p className="font-semibold text-slate-900">Environment variables required</p>
          <p className="mt-1 text-slate-600">
            Add these server-only variables to{" "}
            <code className="font-mono text-xs">.env.local</code> and Vercel (Production +
            Preview). Never prefix with <code className="font-mono text-xs">NEXT_PUBLIC_</code>.
          </p>
          <pre className="mt-3 overflow-x-auto rounded-lg bg-slate-950 p-3 text-xs text-slate-100">
{`UPSTASH_REDIS_REST_URL=https://your-upstash-endpoint.upstash.io
UPSTASH_REDIS_REST_TOKEN=your-upstash-rest-token`}
          </pre>
          <p className="mt-3 text-xs text-slate-500">
            Production CMS media mutations fail closed without these. Auth rate limits can fall
            back to memory locally, but Vercel should always set Upstash.
          </p>
        </div>
      ) : null}

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-slate-900">Connection status</h2>
          <StatusPill
            ok={test ? test.ok : envStatus.configured ? null : false}
            label={
              test
                ? test.ok
                  ? "Connected"
                  : "Failed"
                : envStatus.configured
                  ? isPending
                    ? "Testing…"
                    : "Not tested"
                  : "Not configured"
            }
          />
        </div>
        <div className="grid gap-3 sm:grid-cols-4">
          <div className="rounded-xl bg-slate-50 p-3">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">PING</p>
            <p className="mt-1 text-sm font-semibold text-slate-900">
              {test ? (test.pingOk ? "OK" : "Failed") : "—"}
            </p>
          </div>
          <div className="rounded-xl bg-slate-50 p-3">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Write / read
            </p>
            <p className="mt-1 text-sm font-semibold text-slate-900">
              {test ? (test.readWriteOk ? "OK" : "Failed") : "—"}
            </p>
          </div>
          <div className="rounded-xl bg-slate-50 p-3">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Latency</p>
            <p className="mt-1 text-sm font-semibold text-slate-900">
              {test?.latencyMs != null ? `${test.latencyMs} ms` : "—"}
            </p>
          </div>
          <div className="rounded-xl bg-slate-50 p-3">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Last tested
            </p>
            <p className="mt-1 text-sm font-semibold text-slate-900">
              {test ? new Date(test.testedAt).toLocaleString() : "Not yet"}
            </p>
          </div>
        </div>
        <p className="mt-4 text-sm text-slate-600">
          {test?.message ??
            (isPending
              ? "Running PING and a short write/read check…"
              : "Click Test Upstash connection to verify Redis REST access from this server.")}
        </p>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="mb-2 text-sm font-semibold text-slate-900">Environment</h2>
        <p className="mb-3 text-xs text-slate-500">
          Secrets stay server-side. This panel only shows whether each value is configured in the
          current runtime.
        </p>
        <BoolRow
          label="REST URL"
          ok={envStatus.restUrlConfigured}
          detail={
            envStatus.restUrlHost
              ? `Host: ${envStatus.restUrlHost}`
              : "process.env.UPSTASH_REDIS_REST_URL"
          }
        />
        <BoolRow
          label="REST token"
          ok={envStatus.restTokenConfigured}
          detail="Configured (never displayed)"
        />
        <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
          This page reads env from the <strong>current server process</strong> only. Local{" "}
          <code className="font-mono">npm run dev</code> uses{" "}
          <code className="font-mono">.env.local</code> — Vercel dashboard variables are not
          loaded locally. Restart the dev server after changing env values.
        </p>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="mb-3 text-sm font-semibold text-slate-900">What Upstash powers</h2>
        <ul className="list-disc space-y-2 ps-5 text-sm text-slate-600">
          <li>
            CMS media mutation rate limits (presign, confirm, delete, branding uploads) — required
            in production
          </li>
          <li>Shared auth / login rate-limit counters across Vercel instances</li>
          <li>Optional shared OTP challenge storage when configured</li>
        </ul>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="mb-3 text-sm font-semibold text-slate-900">Related settings</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <Link
            href="/cmsadmin/dashboard/settings/database"
            className="rounded-xl border border-slate-200 px-4 py-3 hover:border-blue-200 hover:bg-blue-50/40"
          >
            <p className="text-sm font-semibold text-slate-900">Database Settings</p>
            <p className="mt-1 text-xs text-slate-500">Supabase connectivity and schema health</p>
          </Link>
          <Link
            href="/cmsadmin/dashboard/settings/media-storage"
            className="rounded-xl border border-slate-200 px-4 py-3 hover:border-blue-200 hover:bg-blue-50/40"
          >
            <p className="text-sm font-semibold text-slate-900">Storage Settings</p>
            <p className="mt-1 text-xs text-slate-500">Cloudflare R2 credentials and upload limits</p>
          </Link>
          <Link
            href="/cmsadmin/dashboard/settings/smtp"
            className="rounded-xl border border-slate-200 px-4 py-3 hover:border-blue-200 hover:bg-blue-50/40"
          >
            <p className="text-sm font-semibold text-slate-900">SMTP / Email</p>
            <p className="mt-1 text-xs text-slate-500">Resend, Postmark, and purpose routing</p>
          </Link>
          <Link
            href="/cmsadmin/dashboard/rbac"
            className="rounded-xl border border-slate-200 px-4 py-3 hover:border-blue-200 hover:bg-blue-50/40"
          >
            <p className="text-sm font-semibold text-slate-900">Roles &amp; RBAC</p>
            <p className="mt-1 text-xs text-slate-500">
              Grant <code className="font-mono text-[11px]">cms.upstash.manage</code>
            </p>
          </Link>
        </div>
      </section>
    </div>
  );
}
