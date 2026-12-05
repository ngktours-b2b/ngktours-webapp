"use client";

import { useActionState } from "react";
import { signInStaffAction, type LoginActionState } from "./actions";

const INITIAL_STATE: LoginActionState = { error: null };

type LoginFormClientProps = {
  bannerMessage?: string | null;
  bannerTone?: "info" | "error";
};

export function LoginFormClient({
  bannerMessage = null,
  bannerTone = "info",
}: LoginFormClientProps) {
  const [state, formAction, isPending] = useActionState(signInStaffAction, INITIAL_STATE);

  const activeError = state.error ?? (bannerTone === "error" ? bannerMessage : null);
  const activeInfo = !state.error && bannerTone === "info" ? bannerMessage : null;

  return (
    <form action={formAction} className="space-y-5" noValidate>
      {activeInfo ? (
        <div
          role="status"
          className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-800"
        >
          {activeInfo}
        </div>
      ) : null}

      {activeError ? (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700"
        >
          {activeError}
        </div>
      ) : null}

      <div className="space-y-1.5">
        <label htmlFor="staff-email" className="block text-sm font-medium text-slate-700">
          Work Email
        </label>
        <input
          id="staff-email"
          name="email"
          type="email"
          autoComplete="email"
          required
          disabled={isPending}
          placeholder="name@ngktours.com"
          className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 disabled:opacity-60"
        />
      </div>

      <div className="space-y-1.5">
        <label htmlFor="staff-password" className="block text-sm font-medium text-slate-700">
          Password
        </label>
        <input
          id="staff-password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
          disabled={isPending}
          className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 disabled:opacity-60"
        />
      </div>

      <button
        type="submit"
        disabled={isPending}
        className="w-full rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-900/30 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {isPending ? "Signing in..." : "Sign in"}
      </button>
    </form>
  );
}
