import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { signOutStorefrontAction } from "@/app/(public)/login/actions";
import { MaterialIcon } from "@/components/ui/MaterialIcon";
import {
  getStorefrontDashboardLabel,
  getStorefrontDashboardPath,
} from "@/lib/auth/storefront-paths";
import { getVerifiedStorefrontUserContext } from "@/lib/auth/staff-auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "My Account",
};

async function MyAccountContent() {
  const { enforceLoginMfaOrRedirect } = await import("@/lib/auth/requires-mfa");
  await enforceLoginMfaOrRedirect();

  const supabase = await createSupabaseServerClient();
  const user = await getVerifiedStorefrontUserContext(supabase);

  if (!user) {
    redirect("/login?next=/myaccount");
  }

  const displayName = user.fullName.trim() || user.email;
  const accountLabel = user.accountType === "agent" ? "B2B Agent" : "NGK Staff";
  const dashboardHref = getStorefrontDashboardPath(user.accountType);
  const dashboardLabel = getStorefrontDashboardLabel(user.accountType);

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-start gap-4">
            <div
              aria-hidden="true"
              className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-[#161950] text-lg font-semibold text-white"
            >
              {displayName.slice(0, 2).toUpperCase()}
            </div>
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-slate-900">{displayName}</h1>
              <p className="mt-1 text-sm text-slate-600">{user.email}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <span className="rounded-full bg-blue-50 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide text-blue-700">
                  {accountLabel}
                </span>
                <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide text-emerald-700">
                  Active
                </span>
              </div>
            </div>
          </div>

          <form action={signOutStorefrontAction}>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
            >
              <MaterialIcon name="logout" className="text-[16px]" />
              Sign out
            </button>
          </form>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <h2 className="text-sm font-bold text-slate-900">Assigned Roles</h2>
          <ul className="mt-3 space-y-1.5">
            {user.roleSlugs.map((slug) => (
              <li key={slug} className="flex items-center gap-2 text-sm text-slate-600">
                <MaterialIcon name="badge" className="text-[16px] text-blue-600" />
                <span className="font-mono text-xs">{slug}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-5">
          <div className="flex items-start gap-3">
            <MaterialIcon name="dashboard" className="mt-0.5 text-[22px] text-slate-400" />
            <div>
              <h2 className="text-sm font-bold text-slate-900">{dashboardLabel}</h2>
              <p className="mt-1 text-sm text-slate-600">
                Your role-based workspace is coming soon. For now you can stay signed in on the
                website with this account.
              </p>
              <Link
                href={dashboardHref}
                className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-blue-700 hover:underline"
              >
                View status
                <MaterialIcon name="arrow_forward" className="text-[16px]" />
              </Link>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}

export default function MyAccountPage() {
  return (
    <div className="container py-10 sm:py-14">
      <div className="mx-auto w-full max-w-3xl">
        <Suspense
          fallback={
            <div className="space-y-4">
              <div className="h-36 animate-pulse rounded-2xl bg-slate-100" />
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="h-40 animate-pulse rounded-2xl bg-slate-100" />
                <div className="h-40 animate-pulse rounded-2xl bg-slate-100" />
              </div>
            </div>
          }
        >
          <MyAccountContent />
        </Suspense>
      </div>
    </div>
  );
}
