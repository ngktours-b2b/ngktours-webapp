"use client";

import {
  useActionState,
  useCallback,
  useEffect,
  useRef,
  useState,
  useTransition,
} from "react";
import {
  clearStorefrontHalfSessionAction,
  signInStorefrontAction,
  type StorefrontLoginActionState,
} from "@/app/(public)/login/actions";
import {
  resendLoginOtpAction,
  verifyLoginOtpAction,
  type VerifyOtpActionState,
} from "@/app/auth/verify-otp/actions";
import { OtpDigitInput } from "@/components/auth/OtpDigitInput";
import { MaterialIcon } from "@/components/ui/MaterialIcon";

const LOGIN_INITIAL: StorefrontLoginActionState = {
  error: null,
  step: "password",
  email: null,
  setupRevealCode: null,
  emailDelivered: true,
};

const OTP_INITIAL: VerifyOtpActionState = { error: null, message: null };

const fieldClassName =
  "h-11 w-full rounded-lg border border-slate-300 bg-white px-4 text-sm text-slate-900 placeholder:text-slate-400 shadow-xs transition focus:border-blue-600 focus:outline-none focus:ring-3 focus:ring-blue-600/15 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:opacity-70";

type StorefrontLoginFormProps = {
  returnTo?: string;
  /** Notifies parent (auth panel) so Login/Register tabs can hide during OTP. */
  onStepChange?: (step: "password" | "otp") => void;
  /**
   * Parent remounts this form (via key) so useActionState returns to password.
   * Used for Back — required because action state keeps step:"otp".
   */
  onResetToPassword?: () => void;
};

export function StorefrontLoginForm({
  returnTo = "/",
  onStepChange,
  onResetToPassword,
}: StorefrontLoginFormProps) {
  const [loginState, loginAction, isLoginPending] = useActionState(
    signInStorefrontAction,
    LOGIN_INITIAL,
  );
  const [otpState, otpAction, isOtpPending] = useActionState(
    verifyLoginOtpAction,
    OTP_INITIAL,
  );
  const [resendState, resendAction, isResending] = useActionState(
    resendLoginOtpAction,
    OTP_INITIAL,
  );
  const [showPassword, setShowPassword] = useState(false);
  const [otpValue, setOtpValue] = useState("");
  const [appliedSetupCode, setAppliedSetupCode] = useState<string | null>(null);
  const [isNavigating, startNavigate] = useTransition();
  const [isAutoSubmitting, startAutoSubmit] = useTransition();
  const autoSubmittedFor = useRef<string | null>(null);

  const step = loginState.step === "otp" ? "otp" : "password";
  const emailHint = loginState.email;
  const setupCode = loginState.step === "otp" ? loginState.setupRevealCode : null;
  const emailDelivered =
    loginState.step === "otp" ? loginState.emailDelivered : true;

  useEffect(() => {
    onStepChange?.(step);
  }, [step, onStepChange]);

  // Seed OTP boxes from the local setup reveal code without an effect.
  if (setupCode && setupCode !== appliedSetupCode && otpValue.length === 0) {
    setAppliedSetupCode(setupCode);
    setOtpValue(setupCode);
  }

  const submitOtp = useCallback(
    (code: string) => {
      const normalized = code.replace(/\D/g, "").slice(0, 6);
      if (normalized.length !== 6 || autoSubmittedFor.current === normalized) return;
      autoSubmittedFor.current = normalized;
      setOtpValue(normalized);
      const formData = new FormData();
      formData.set("otpCode", normalized);
      startAutoSubmit(() => {
        otpAction(formData);
      });
    },
    [otpAction, startAutoSubmit],
  );

  useEffect(() => {
    if (step !== "otp") return;
    try {
      const pending = sessionStorage.getItem("ngk_pending_otp")?.replace(/\D/g, "") ?? "";
      if (/^\d{6}$/.test(pending)) {
        sessionStorage.removeItem("ngk_pending_otp");
        submitOtp(pending);
      }
    } catch {
      // ignore storage errors
    }
  }, [step, submitOtp]);

  const handleBackToLogin = useCallback(() => {
    startNavigate(() => {
      void clearStorefrontHalfSessionAction().then(() => {
        onStepChange?.("password");
        onResetToPassword?.();
      });
    });
  }, [onResetToPassword, onStepChange, startNavigate]);

  const otpError = otpState.error ?? resendState.error ?? null;
  const otpMessage = otpState.message ?? resendState.message ?? null;
  const busy = isOtpPending || isAutoSubmitting || isResending || isNavigating;

  if (step === "otp") {
    return (
      <div className="space-y-5">
        <button
          type="button"
          onClick={handleBackToLogin}
          disabled={busy}
          className="inline-flex items-center gap-1 rounded-lg px-1.5 py-1 text-sm font-semibold text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 focus:outline-none focus:ring-3 focus:ring-blue-600/15 disabled:opacity-60"
        >
          <MaterialIcon name="arrow_back" className="text-[18px]" />
          Back to sign in
        </button>

        <div className="space-y-2">
          <h2 className="text-lg font-bold tracking-tight text-slate-900">
            Enter verification code
          </h2>
          <p className="text-sm text-slate-500">
            {emailDelivered
              ? `We emailed a 6-digit code${emailHint ? ` to ${emailHint}` : ""}. Paste it or type below — you will be signed in automatically.`
              : "Email delivery is not configured yet. Use the setup code below to finish signing in."}
          </p>
        </div>

        {setupCode && !emailDelivered ? (
          <div
            role="status"
            className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-3 text-sm text-amber-950"
          >
            <p className="font-semibold">Setup verification code</p>
            <p className="mt-1 font-mono text-2xl tracking-[0.35em]">{setupCode}</p>
          </div>
        ) : null}

        {otpError ? (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-3 text-sm text-red-700"
          >
            <MaterialIcon name="error" className="mt-0.5 shrink-0 text-[18px] text-red-600" />
            <span>{otpError}</span>
          </div>
        ) : null}

        {otpMessage ? (
          <div
            role="status"
            className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-3 text-sm text-emerald-700"
          >
            {otpMessage}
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
            <label htmlFor="storefront-otp" className="block text-sm font-medium text-slate-700">
              Verification code
            </label>
            <OtpDigitInput
              idPrefix="storefront-otp"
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
            {isOtpPending || isAutoSubmitting ? (
              <>
                <span
                  className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white"
                  aria-hidden="true"
                />
                <span>Verifying...</span>
              </>
            ) : (
              "Verify and continue"
            )}
          </button>
        </form>

        <form action={resendAction}>
          <button
            type="submit"
            disabled={busy}
            className="w-full text-sm font-medium text-slate-600 underline-offset-2 hover:underline disabled:opacity-60"
          >
            {isResending ? "Sending a new code..." : "Resend code"}
          </button>
        </form>
      </div>
    );
  }

  return (
    <form action={loginAction} className="space-y-5" noValidate>
      <input type="hidden" name="next" value={returnTo} />
      {loginState.error ? (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-3 text-sm text-red-700"
        >
          <MaterialIcon name="error" className="mt-0.5 shrink-0 text-[18px] text-red-600" />
          <span>{loginState.error}</span>
        </div>
      ) : null}

      <div className="space-y-1.5">
        <label htmlFor="storefront-email" className="block text-sm font-medium text-slate-700">
          Work Email <span className="text-red-500" aria-hidden="true">*</span>
        </label>
        <input
          id="storefront-email"
          name="email"
          type="email"
          autoComplete="email"
          required
          disabled={isLoginPending}
          placeholder="you@company.com"
          className={fieldClassName}
        />
      </div>

      <div className="space-y-1.5">
        <label htmlFor="storefront-password" className="block text-sm font-medium text-slate-700">
          Password <span className="text-red-500" aria-hidden="true">*</span>
        </label>
        <div className="relative">
          <input
            id="storefront-password"
            name="password"
            type={showPassword ? "text" : "password"}
            autoComplete="current-password"
            required
            disabled={isLoginPending}
            placeholder="Enter your password"
            className={`${fieldClassName} pr-11`}
          />
          <button
            type="button"
            onClick={() => setShowPassword((prev) => !prev)}
            disabled={isLoginPending}
            aria-label={showPassword ? "Hide password" : "Show password"}
            className="absolute inset-y-0 right-0 flex items-center px-3 text-slate-500 transition hover:text-slate-700 focus:outline-none"
          >
            <MaterialIcon name={showPassword ? "visibility_off" : "visibility"} className="text-[20px]" />
          </button>
        </div>
      </div>

      <button
        type="submit"
        disabled={isLoginPending}
        className="flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white shadow-xs transition hover:bg-blue-700 focus:outline-none focus:ring-3 focus:ring-blue-600/30 disabled:cursor-not-allowed disabled:opacity-65"
      >
        {isLoginPending ? (
          <>
            <span
              className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white"
              aria-hidden="true"
            />
            <span>Signing in...</span>
          </>
        ) : (
          "Sign In"
        )}
      </button>
    </form>
  );
}
