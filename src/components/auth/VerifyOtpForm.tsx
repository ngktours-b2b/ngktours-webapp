"use client";

import {
  useActionState,
  useCallback,
  useRef,
  useState,
  useTransition,
} from "react";
import {
  resendLoginOtpAction,
  verifyLoginOtpAction,
  type VerifyOtpActionState,
} from "@/app/auth/verify-otp/actions";
import { OtpDigitInput } from "@/components/auth/OtpDigitInput";
import { MaterialIcon } from "@/components/ui/MaterialIcon";

const INITIAL: VerifyOtpActionState = { error: null, message: null };

type VerifyOtpFormProps = {
  defaultOtp?: string;
};

/** Shared OTP digit form (CMS login embeds its own copy; this remains for other portals). */
export function VerifyOtpForm({ defaultOtp }: VerifyOtpFormProps) {
  const [verifyState, verifyAction, isVerifying] = useActionState(
    verifyLoginOtpAction,
    INITIAL,
  );
  const [resendState, resendAction, isResending] = useActionState(
    resendLoginOtpAction,
    INITIAL,
  );
  const [otpValue, setOtpValue] = useState(defaultOtp ?? "");
  const [isAutoSubmitting, startAutoSubmit] = useTransition();
  const autoSubmittedFor = useRef<string | null>(null);

  const submitOtp = useCallback(
    (code: string) => {
      const normalized = code.replace(/\D/g, "").slice(0, 6);
      if (normalized.length !== 6 || autoSubmittedFor.current === normalized) {
        return;
      }
      autoSubmittedFor.current = normalized;
      setOtpValue(normalized);
      const formData = new FormData();
      formData.set("otpCode", normalized);
      startAutoSubmit(() => {
        verifyAction(formData);
      });
    },
    [startAutoSubmit, verifyAction],
  );

  const error = verifyState.error ?? resendState.error;
  const message = verifyState.message ?? resendState.message;
  const busy = isVerifying || isAutoSubmitting || isResending;

  return (
    <div className="space-y-4">
      {error ? (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-3 text-sm text-red-700"
        >
          <MaterialIcon name="error" className="mt-0.5 shrink-0 text-[18px] text-red-600" />
          <span>{error}</span>
        </div>
      ) : null}
      {message ? (
        <div
          role="status"
          className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-3 text-sm text-emerald-700"
        >
          {message}
        </div>
      ) : null}

      <form
        className="space-y-5"
        onSubmit={(event) => {
          event.preventDefault();
          submitOtp(otpValue);
        }}
      >
        <div className="space-y-2">
          <label htmlFor="otp" className="block text-sm font-medium text-slate-700">
            Verification code
          </label>
          <OtpDigitInput
            value={otpValue}
            disabled={busy}
            onChange={(next) => {
              autoSubmittedFor.current = null;
              setOtpValue(next);
            }}
            onComplete={submitOtp}
          />
        </div>
        <button
          type="submit"
          disabled={busy || otpValue.length !== 6}
          className="flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white shadow-xs transition hover:bg-blue-700 focus:outline-none focus:ring-3 focus:ring-blue-600/30 disabled:cursor-not-allowed disabled:opacity-65"
        >
          {isVerifying || isAutoSubmitting ? "Verifying..." : "Verify and continue"}
        </button>
      </form>

      <form action={resendAction}>
        <button
          type="submit"
          disabled={busy}
          className="w-full text-sm font-medium text-slate-600 underline-offset-2 hover:underline disabled:opacity-60"
        >
          {isResending ? "Sending..." : "Resend code"}
        </button>
      </form>
    </div>
  );
}
