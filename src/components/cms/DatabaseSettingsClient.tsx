"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import {
  refreshDatabaseSettingsAction,
  testDatabaseConnectionAction,
  type DatabaseSettingsActionState,
} from "@/app/cmsadmin/dashboard/settings/database/actions";
import { MaterialIcon } from "@/components/ui/MaterialIcon";
import type {
  DatabaseConnectionTestResult,
  DatabaseEnvStatus,
} from "@/lib/cms/database-settings";

type Props = {
  envStatus: DatabaseEnvStatus;
  initialTest: DatabaseConnectionTestResult | null;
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

function BoolRow({ label, ok, detail }: { label: string; ok: boolean; detail?: string }) {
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

export function DatabaseSettingsClient({
  envStatus: initialEnv,
  initialTest,
  canManage,
}: Props) {
  const [state, setState] = useState<DatabaseSettingsActionState>({
    ok: initialTest?.ok ?? false,
    message: initialTest?.ok ? initialTest.message : null,
    error: initialTest && !initialTest.ok ? initialTest.message : null,
    envStatus: initialEnv,
    test: initialTest ?? undefined,
  });
  const [isPending, startTransition] = useTransition();
  const autoTestStarted = useRef(false);

  const envStatus = state.envStatus ?? initialEnv;
  const test = state.test ?? initialTest;
  const feedback = state.message || state.error;
  const feedbackOk = Boolean(state.message && !state.error);

  const run = (action: () => Promise<DatabaseSettingsActionState>) => {
    startTransition(async () => {
      const result = await action();
      setState(result);
    });
  };

  // Run the heavy schema probe after paint so opening this page stays fast.
  useEffect(() => {
    if (!canManage || initialTest || autoTestStarted.current) return;
    autoTestStarted.current = true;
    startTransition(async () => {
      const result = await testDatabaseConnectionAction();
      setState(result);
    });
  }, [canManage, initialTest]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Database Settings</h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-500">
            Check Supabase connectivity, schema readiness, and critical environment
            configuration for CMS, auth, and media.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={!canManage || isPending}
            onClick={() => run(refreshDatabaseSettingsAction)}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
          >
            <MaterialIcon name="refresh" className="!text-[18px]" />
            Refresh
          </button>
          <button
            type="button"
            disabled={!canManage || isPending}
            onClick={() => run(testDatabaseConnectionAction)}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-3 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-60"
          >
            <MaterialIcon name="cable" className="!text-[18px]" />
            {isPending ? "Testing…" : "Test database connection"}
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

      {test && !test.schemaReady ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
          <p className="font-semibold">Schema not fully applied</p>
          <p className="mt-1">
            Open the Supabase SQL Editor for this project and run the full{" "}
            <code className="rounded bg-amber-100 px-1 font-mono text-xs">database-ngk.sql</code>{" "}
            file once. Then click <strong>Test database connection</strong> again.
          </p>
        </div>
      ) : null}

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-slate-900">Connection status</h2>
          <StatusPill
            ok={test ? test.ok : null}
            label={test ? (test.ok ? "Connected" : "Not ready") : isPending ? "Testing…" : "Pending"}
          />
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-xl bg-slate-50 p-3">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Auth API</p>
            <p className="mt-1 text-sm font-semibold text-slate-900">
              {test ? (test.authApiOk ? "Reachable" : "Failed") : "—"}
            </p>
          </div>
          <div className="rounded-xl bg-slate-50 p-3">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Database API</p>
            <p className="mt-1 text-sm font-semibold text-slate-900">
              {test ? (test.databaseApiOk ? "Reachable" : "Failed") : "—"}
            </p>
          </div>
          <div className="rounded-xl bg-slate-50 p-3">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Last tested</p>
            <p className="mt-1 text-sm font-semibold text-slate-900">
              {test ? new Date(test.testedAt).toLocaleString() : "Not yet"}
            </p>
          </div>
        </div>
        <p className="mt-4 text-sm text-slate-600">
          {test?.message ??
            (isPending
              ? "Running connection and schema checks…"
              : "Click Test database connection to probe Auth, Database, and schema health.")}
        </p>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="mb-2 text-sm font-semibold text-slate-900">Environment</h2>
        <p className="mb-3 text-xs text-slate-500">
          Secrets stay server-side. This panel only shows whether each value is configured.
        </p>
        <BoolRow
          label="Supabase project URL"
          ok={envStatus.supabaseUrlConfigured}
          detail={envStatus.supabaseUrlHost ?? undefined}
        />
        <BoolRow
          label="Project ref"
          ok={Boolean(envStatus.projectRef)}
          detail={envStatus.projectRef ?? undefined}
        />
        <BoolRow
          label="Anon / publishable key"
          ok={envStatus.anonOrPublishableKeyConfigured}
        />
        <BoolRow label="Service role key" ok={envStatus.serviceRoleKeyConfigured} />
        <BoolRow
          label="Site URL"
          ok={envStatus.siteUrlConfigured}
          detail={envStatus.siteUrl ?? undefined}
        />
        <BoolRow
          label="R2 account ID"
          ok={envStatus.r2AccountConfigured}
          detail="process.env.R2_ACCOUNT_ID in this runtime"
        />
        <BoolRow
          label="R2 access key"
          ok={envStatus.r2AccessKeyConfigured}
          detail="process.env.R2_ACCESS_KEY_ID in this runtime"
        />
        <BoolRow
          label="R2 secret key"
          ok={envStatus.r2SecretConfigured}
          detail="process.env.R2_SECRET_ACCESS_KEY in this runtime"
        />
        <BoolRow
          label="R2 public URL"
          ok={envStatus.r2PublicUrlConfigured}
          detail="process.env.R2_PUBLIC_URL in this runtime"
        />
        <BoolRow
          label="Upstash Redis REST URL"
          ok={envStatus.upstashRestUrlConfigured}
          detail="process.env.UPSTASH_REDIS_REST_URL — open Upstash settings to test"
        />
        <BoolRow
          label="Upstash Redis REST token"
          ok={envStatus.upstashRestTokenConfigured}
          detail="process.env.UPSTASH_REDIS_REST_TOKEN (never displayed)"
        />
        <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
          This page reads env from the <strong>current server process</strong> only. Local{" "}
          <code className="font-mono">npm run dev</code> uses{" "}
          <code className="font-mono">.env.local</code> — Vercel dashboard variables are not
          loaded locally. Copy <code className="font-mono">R2_*</code> /{" "}
          <code className="font-mono">UPSTASH_*</code> into{" "}
          <code className="font-mono">.env.local</code>, restart the dev server, then refresh.
          On a Vercel deployment they apply after redeploy.
        </p>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="mb-2 text-sm font-semibold text-slate-900">Schema health</h2>
        <p className="mb-3 text-xs text-slate-500">
          Core tables for CMS login, RBAC, branding, media, and SMTP.{" "}
          <strong className="font-semibold">Missing</strong> = create tables via{" "}
          <code className="font-mono">database-ngk.sql</code>.{" "}
          <strong className="font-semibold">Grants needed</strong> = table exists; run the latest{" "}
          <code className="font-mono">database-ngk-patch.sql</code>. Branding logos also need{" "}
          <code className="font-mono">R2_*</code> in <code className="font-mono">.env.local</code>.
        </p>
        <div className="divide-y divide-slate-100">
          {test ? (
            test.checks.map((check) => (
              <div key={check.id} className="flex items-start justify-between gap-3 py-3">
                <div>
                  <p className="text-sm font-medium text-slate-800">{check.label}</p>
                  <p className="mt-0.5 text-xs text-slate-500">{check.detail}</p>
                </div>
                <StatusPill ok={check.ok} label={check.statusLabel} />
              </div>
            ))
          ) : (
            <p className="py-3 text-sm text-slate-500">
              {isPending ? "Checking schema tables…" : "Schema checks appear after the first connection test."}
            </p>
          )}
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="mb-3 text-sm font-semibold text-slate-900">Related settings</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <Link
            href="/cmsadmin/dashboard/settings/smtp"
            className="rounded-xl border border-slate-200 px-4 py-3 hover:border-blue-200 hover:bg-blue-50/40"
          >
            <p className="text-sm font-semibold text-slate-900">SMTP / Email</p>
            <p className="mt-1 text-xs text-slate-500">Resend, Postmark, and purpose routing</p>
          </Link>
          <Link
            href="/cmsadmin/dashboard/settings/upstash"
            className="rounded-xl border border-slate-200 px-4 py-3 hover:border-blue-200 hover:bg-blue-50/40"
          >
            <p className="text-sm font-semibold text-slate-900">Upstash Redis</p>
            <p className="mt-1 text-xs text-slate-500">
              Distributed rate limits and connection test
            </p>
          </Link>
          <Link
            href="/cmsadmin/dashboard/settings/media-storage"
            className="rounded-xl border border-slate-200 px-4 py-3 hover:border-blue-200 hover:bg-blue-50/40"
          >
            <p className="text-sm font-semibold text-slate-900">Storage Settings</p>
            <p className="mt-1 text-xs text-slate-500">Cloudflare R2 credentials and upload limits</p>
          </Link>
          <Link
            href="/cmsadmin/dashboard/settings/media-gallery"
            className="rounded-xl border border-slate-200 px-4 py-3 hover:border-blue-200 hover:bg-blue-50/40"
          >
            <p className="text-sm font-semibold text-slate-900">Media Gallery</p>
            <p className="mt-1 text-xs text-slate-500">Browse and manage uploaded media assets</p>
          </Link>
          <Link
            href="/cmsadmin/dashboard/content/branding"
            className="rounded-xl border border-slate-200 px-4 py-3 hover:border-blue-200 hover:bg-blue-50/40"
          >
            <p className="text-sm font-semibold text-slate-900">Branding</p>
            <p className="mt-1 text-xs text-slate-500">Logos, contacts, and social links</p>
          </Link>
          <Link
            href="/cmsadmin/dashboard/rbac"
            className="rounded-xl border border-slate-200 px-4 py-3 hover:border-blue-200 hover:bg-blue-50/40"
          >
            <p className="text-sm font-semibold text-slate-900">Roles &amp; RBAC</p>
            <p className="mt-1 text-xs text-slate-500">Permissions that gate CMS modules</p>
          </Link>
        </div>
      </section>
    </div>
  );
}
