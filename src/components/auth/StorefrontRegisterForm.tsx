"use client";

import { useActionState, useState } from "react";
import {
  registerStorefrontAgentAction,
  type StorefrontRegisterActionState,
} from "@/app/(public)/login/actions";
import { MaterialIcon } from "@/components/ui/MaterialIcon";
import { MIN_STAFF_PASSWORD_LENGTH } from "@/lib/validation/cms";

const INITIAL_STATE: StorefrontRegisterActionState = { error: null, message: null };

const fieldClassName =
  "h-11 w-full rounded-lg border border-slate-300 bg-white px-4 text-sm text-slate-900 placeholder:text-slate-400 shadow-xs transition focus:border-blue-600 focus:outline-none focus:ring-3 focus:ring-blue-600/15 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:opacity-70";

type StorefrontRegisterFormProps = {
  returnTo?: string;
};

export function StorefrontRegisterForm({ returnTo = "/" }: StorefrontRegisterFormProps) {
  const [state, formAction, isPending] = useActionState(
    registerStorefrontAgentAction,
    INITIAL_STATE,
  );
  const [showPassword, setShowPassword] = useState(false);

  return (
    <form action={formAction} className="space-y-5" noValidate>
      <input type="hidden" name="next" value={returnTo} />
      {state.error ? (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-3 text-sm text-red-700"
        >
          <MaterialIcon name="error" className="mt-0.5 shrink-0 text-[18px] text-red-600" />
          <span>{state.error}</span>
        </div>
      ) : null}
      {state.message ? (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-3 text-sm text-emerald-800"
        >
          <MaterialIcon name="check_circle" className="mt-0.5 shrink-0 text-[18px] text-emerald-600" />
          <span>{state.message}</span>
        </div>
      ) : null}

      <p className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-3 text-xs text-slate-600">
        Create a <strong>B2B Agent</strong> account. You must verify your email, then an NGK admin
        must activate your account before you can sign in. MFA/OTP is enabled by default.
      </p>

      <div className="space-y-1.5">
        <label htmlFor="register-full-name" className="block text-sm font-medium text-slate-700">
          Full Name <span className="text-red-500" aria-hidden="true">*</span>
        </label>
        <input
          id="register-full-name"
          name="fullName"
          type="text"
          autoComplete="name"
          required
          disabled={isPending}
          placeholder="Your full name"
          className={fieldClassName}
        />
      </div>

      <div className="space-y-1.5">
        <label htmlFor="register-email" className="block text-sm font-medium text-slate-700">
          Work Email <span className="text-red-500" aria-hidden="true">*</span>
        </label>
        <input
          id="register-email"
          name="email"
          type="email"
          autoComplete="email"
          required
          disabled={isPending}
          placeholder="you@agency.com"
          className={fieldClassName}
        />
      </div>

      <div className="space-y-1.5">
        <label htmlFor="register-password" className="block text-sm font-medium text-slate-700">
          Password <span className="text-red-500" aria-hidden="true">*</span>
        </label>
        <div className="relative">
          <input
            id="register-password"
            name="password"
            type={showPassword ? "text" : "password"}
            autoComplete="new-password"
            required
            minLength={MIN_STAFF_PASSWORD_LENGTH}
            disabled={isPending}
            placeholder={`At least ${MIN_STAFF_PASSWORD_LENGTH} characters`}
            className={`${fieldClassName} pr-11`}
          />
          <button
            type="button"
            onClick={() => setShowPassword((prev) => !prev)}
            disabled={isPending}
            aria-label={showPassword ? "Hide password" : "Show password"}
            className="absolute inset-y-0 right-0 flex items-center px-3 text-slate-500 transition hover:text-slate-700 focus:outline-none"
          >
            <MaterialIcon name={showPassword ? "visibility_off" : "visibility"} className="text-[20px]" />
          </button>
        </div>
      </div>

      <div className="space-y-1.5">
        <label htmlFor="register-confirm" className="block text-sm font-medium text-slate-700">
          Confirm Password <span className="text-red-500" aria-hidden="true">*</span>
        </label>
        <input
          id="register-confirm"
          name="confirmPassword"
          type={showPassword ? "text" : "password"}
          autoComplete="new-password"
          required
          minLength={MIN_STAFF_PASSWORD_LENGTH}
          disabled={isPending}
          placeholder="Re-enter your password"
          className={fieldClassName}
        />
      </div>

      <button
        type="submit"
        disabled={isPending}
        className="flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white shadow-xs transition hover:bg-blue-700 focus:outline-none focus:ring-3 focus:ring-blue-600/30 disabled:cursor-not-allowed disabled:opacity-65"
      >
        {isPending ? (
          <>
            <span
              className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white"
              aria-hidden="true"
            />
            <span>Creating account...</span>
          </>
        ) : (
          "Create Agent Account"
        )}
      </button>
    </form>
  );
}
