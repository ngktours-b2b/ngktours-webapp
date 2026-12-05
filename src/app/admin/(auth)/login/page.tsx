import { Suspense } from "react";
import { CmsConfigMissing } from "@/components/cms/CmsConfigMissing";
import { getVerifiedStaffContext } from "@/lib/auth/staff-auth";
import { createOptionalSupabaseServerClient } from "@/lib/supabase/server";
import { signOutStaffAction } from "./actions";
import { LoginFormClient } from "./LoginFormClient";

type LoginPageProps = {
  searchParams: Promise<{
    error?: string | string[];
    status?: string | string[];
  }>;
};

function firstParam(value: string | string[] | undefined): string | null {
  if (typeof value === "string") {
    return value;
  }
  if (Array.isArray(value) && value.length > 0) {
    return value[0] ?? null;
  }
  return null;
}

async function LoginContent({ searchParams }: LoginPageProps) {
  const resolvedParams = await searchParams;
  const errorCode = firstParam(resolvedParams.error);
  const statusCode = firstParam(resolvedParams.status);

  const supabase = await createOptionalSupabaseServerClient();
  if (!supabase) {
    return (
      <CmsConfigMissing title="Admin authentication is not configured" />
    );
  }

  const staffContext = await getVerifiedStaffContext(supabase);

  if (staffContext) {
    return (
      <div className="space-y-6">
        <div className="space-y-1">
          <p className="text-xs font-semibold uppercase tracking-wider text-emerald-700">
            Verified Staff Session
          </p>
          <h1 className="text-xl font-bold text-slate-900">NGK Tours Admin Access</h1>
          <p className="text-sm text-slate-600">
            Server-side identity, active staff status, role membership, and RBAC permissions are
            verified.
          </p>
        </div>

        <dl className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-slate-50 px-4 text-sm">
          <div className="flex justify-between gap-4 py-3">
            <dt className="font-medium text-slate-600">Account</dt>
            <dd className="text-right font-medium text-slate-900">{staffContext.email}</dd>
          </div>
          <div className="flex justify-between gap-4 py-3">
            <dt className="font-medium text-slate-600">Name</dt>
            <dd className="text-right text-slate-900">{staffContext.fullName || "—"}</dd>
          </div>
          <div className="flex justify-between gap-4 py-3">
            <dt className="font-medium text-slate-600">Active Roles</dt>
            <dd className="text-right font-mono text-xs text-slate-900">
              {staffContext.roleSlugs.join(", ")}
            </dd>
          </div>
          <div className="flex justify-between gap-4 py-3">
            <dt className="font-medium text-slate-600">Effective Permissions</dt>
            <dd className="text-right font-medium text-slate-900">
              {staffContext.permissions.length} granted
            </dd>
          </div>
        </dl>

        <form action={signOutStaffAction}>
          <button
            type="submit"
            className="w-full rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 transition hover:bg-slate-100 focus:outline-none focus:ring-2 focus:ring-slate-400/40"
          >
            Sign out
          </button>
        </form>
      </div>
    );
  }

  let bannerMessage: string | null = null;
  let bannerTone: "info" | "error" = "info";

  if (statusCode === "password_set") {
    bannerMessage = "Your password has been updated. Please sign in with your new password.";
    bannerTone = "info";
  } else if (errorCode === "invalid_link") {
    bannerMessage = "That sign-in or recovery link is invalid or has expired.";
    bannerTone = "error";
  }

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
          NGK Tours Internal
        </p>
        <h1 className="text-xl font-bold text-slate-900">Staff Sign In</h1>
        <p className="text-sm text-slate-600">
          Sign in with your authorized NGK Tours staff account.
        </p>
      </div>

      <LoginFormClient bannerMessage={bannerMessage} bannerTone={bannerTone} />
    </div>
  );
}

export default function AdminLoginPage({ searchParams }: LoginPageProps) {
  return (
    <Suspense
      fallback={
        <div className="space-y-4">
          <div className="h-5 w-32 animate-pulse rounded bg-slate-200" />
          <div className="h-7 w-48 animate-pulse rounded bg-slate-200" />
          <div className="h-10 w-full animate-pulse rounded bg-slate-100" />
          <div className="h-10 w-full animate-pulse rounded bg-slate-100" />
        </div>
      }
    >
      <LoginContent searchParams={searchParams} />
    </Suspense>
  );
}
