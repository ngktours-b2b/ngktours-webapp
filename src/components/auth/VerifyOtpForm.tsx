"use client";

import { useActionState } from "react";
import {
  resendLoginOtpAction,
  verifyLoginOtpAction,
  type VerifyOtpActionState,
} from "@/app/auth/verify-otp/actions";

const INITIAL: VerifyOtpActionState = { error: null, message: null };

export function VerifyOtpForm() {
  const [verifyState, verifyAction, isVerifying] = useActionState(
    verifyLoginOtpAction,
    INITIAL,
  );
  const [resendState, resendAction, isResending] = useActionState(
    resendLoginOtpAction,
    INITIAL,
  );

  const error = verifyState.error ?? resendState.error;
  const message = verifyState.message ?? resendState.message;

  return (
    <div className="space-y-4">
      {error ? (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
          {error}
        </div>
      ) : null}
      {message ? (
        <div role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-700">
          {message}
        </div>
      ) : null}

      <form action={verifyAction} className="space-y-3">
        <label htmlFor="otpCode" className="block text-sm font-semibold text-slate-700">
          Verification code
        </label>
        <input
          id="otpCode"
          name="otpCode"
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="\d{6}"
          maxLength={6}
          required
          className="h-11 w-full rounded-xl border border-slate-300 px-3 text-center text-lg tracking-[0.35em] focus:border-blue-600 focus:outline-none"
          placeholder="••••••"
        />
        <button
          type="submit"
          disabled={isVerifying}
          className="h-11 w-full rounded-xl bg-blue-600 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
        >
          {isVerifying ? "Verifying..." : "Verify and continue"}
        </button>
      </form>

      <form action={resendAction}>
        <button
          type="submit"
          disabled={isResending}
          className="w-full text-sm font-medium text-slate-600 underline-offset-2 hover:underline disabled:opacity-60"
        >
          {isResending ? "Sending..." : "Resend code"}
        </button>
      </form>
    </div>
  );
}
