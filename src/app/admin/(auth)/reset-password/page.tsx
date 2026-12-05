import Link from "next/link";
import { Suspense } from "react";
import { getActiveStaffForPasswordReset } from "@/lib/auth/staff-auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { ResetPasswordFormClient } from "./ResetPasswordFormClient";

async function ResetPasswordContent() {
  const supabase = await createSupabaseServerClient();
  const staff = await getActiveStaffForPasswordReset(supabase);

  if (!staff) {
    return (
      <div className="space-y-5">
        <div className="space-y-1">
          <p className="text-xs font-semibold uppercase tracking-wider text-red-600">
            Access Denied
          </p>
          <h1 className="text-xl font-bold text-slate-900">Password Reset Unavailable</h1>
          <p className="text-sm text-slate-600">
            A valid recovery session for an active NGK Tours staff account is required to set a
            password.
          </p>
        </div>

        <Link
          href="/admin/login"
          className="inline-flex w-full items-center justify-center rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-slate-800"
        >
          Return to Staff Sign In
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
          NGK Tours Internal
        </p>
        <h1 className="text-xl font-bold text-slate-900">Set Staff Password</h1>
        <p className="text-sm text-slate-600">
          Choose a strong password for <span className="font-medium text-slate-900">{staff.email}</span>.
        </p>
      </div>

      <ResetPasswordFormClient />
    </div>
  );
}

export default function AdminResetPasswordPage() {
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
      <ResetPasswordContent />
    </Suspense>
  );
}
