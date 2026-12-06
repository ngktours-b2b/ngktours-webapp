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
  clearStorefrontRegisterChallengeAction,
  registerStorefrontAgentAction,
  resendStorefrontRegisterOtpAction,
  verifyStorefrontRegisterOtpAction,
  type StorefrontRegisterActionState,
} from "@/app/(public)/login/actions";
import { OtpDigitInput } from "@/components/auth/OtpDigitInput";
import { CountryCodeSelect } from "@/components/ui/CountryCodeSelect";
import { MaterialIcon } from "@/components/ui/MaterialIcon";

const INITIAL_STATE: StorefrontRegisterActionState = {
  error: null,
  message: null,
  step: "form",
  email: null,
  fullName: null,
  companyName: null,
  phoneCountryCode: null,
  phoneNumber: null,
  setupRevealCode: null,
  emailDelivered: true,
};

const fieldClassName =
  "h-11 w-full rounded-lg border border-slate-300 bg-white px-4 text-sm text-slate-900 placeholder:text-slate-400 shadow-xs transition focus:border-blue-600 focus:outline-none focus:ring-3 focus:ring-blue-600/15 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:opacity-70";

type StorefrontRegisterFormProps = {
  returnTo?: string;
  onStepChange?: (step: "form" | "otp" | "done") => void;
  onResetToForm?: () => void;
  onGoToSignIn?: () => void;
};

export function StorefrontRegisterForm({
  returnTo = "/",
  onStepChange,
  onResetToForm,
  onGoToSignIn,
}: StorefrontRegisterFormProps) {
  const [registerState, registerAction, isRegisterPending] = useActionState(
    registerStorefrontAgentAction,
    INITIAL_STATE,
  );
  const [otpState, otpAction, isOtpPending] = useActionState(
    verifyStorefrontRegisterOtpAction,
    INITIAL_STATE,
  );
  const [resendState, resendAction, isResending] = useActionState(
    resendStorefrontRegisterOtpAction,
    INITIAL_STATE,
  );
  const [countryCode, setCountryCode] = useState("+971");
  const [otpValue, setOtpValue] = useState("");
  const [appliedSetupCode, setAppliedSetupCode] = useState<string | null>(null);
  const [isNavigating, startNavigate] = useTransition();
  const [isAutoSubmitting, startAutoSubmit] = useTransition();
  const autoSubmittedFor = useRef<string | null>(null);

  // Keep OTP verify action seeded with latest register challenge metadata.
  const challengeState =
    registerState.step === "otp" || registerState.step === "done"
      ? registerState
      : otpState.step === "otp" || otpState.step === "done"
        ? otpState
        : registerState;

  const step =
    otpState.step === "done"
      ? "done"
      : registerState.step === "otp" || otpState.step === "otp"
        ? "otp"
        : "form";

  const emailHint = challengeState.email;
  const setupCode =
    step === "otp"
      ? (resendState.setupRevealCode ??
        registerState.setupRevealCode ??
        otpState.setupRevealCode)
      : null;
  const emailDelivered =
    step === "otp"
      ? (resendState.emailDelivered &&
          (registerState.emailDelivered || otpState.emailDelivered)) ||
        registerState.emailDelivered ||
        otpState.emailDelivered ||
        resendState.emailDelivered
      : true;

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

  const handleBackToForm = useCallback(() => {
    startNavigate(() => {
      void clearStorefrontRegisterChallengeAction().then(() => {
        onStepChange?.("form");
        onResetToForm?.();
      });
    });
  }, [onResetToForm, onStepChange, startNavigate]);

  const otpError = otpState.error ?? resendState.error ?? null;
  const otpMessage = resendState.message ?? registerState.message ?? null;
  const busy =
    isRegisterPending || isOtpPending || isAutoSubmitting || isResending || isNavigating;

  if (step === "done") {
    return (
      <div className="space-y-5">
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-3 text-sm text-emerald-800"
        >
          <MaterialIcon
            name="check_circle"
            className="mt-0.5 shrink-0 text-[18px] text-emerald-600"
          />
          <span>
            {otpState.message ??
              registerState.message ??
              "Registration complete. Waiting for NGK admin approval."}
          </span>
        </div>
        <p className="text-sm text-slate-600">
          After approval, sign in and use <strong>Forgot password</strong> to set your
          password on first login.
        </p>
        {onGoToSignIn ? (
          <button
            type="button"
            onClick={onGoToSignIn}
            className="flex h-11 w-full items-center justify-center rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white shadow-xs transition hover:bg-blue-700 focus:outline-none focus:ring-3 focus:ring-blue-600/30"
          >
            Go to Sign In
          </button>
        ) : null}
      </div>
    );
  }

  if (step === "otp") {
    return (
      <div className="space-y-5">
        <button
          type="button"
          onClick={handleBackToForm}
          disabled={busy}
          className="inline-flex items-center gap-1 rounded-lg px-1.5 py-1 text-sm font-semibold text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 focus:outline-none focus:ring-3 focus:ring-blue-600/15 disabled:opacity-60"
        >
          <MaterialIcon name="arrow_back" className="text-[18px]" />
          Back to registration
        </button>

        <div className="space-y-2">
          <h2 className="text-lg font-bold tracking-tight text-slate-900">
            Verify your email
          </h2>
          <p className="text-sm text-slate-500">
            {emailDelivered
              ? `We emailed a 6-digit code${emailHint ? ` to ${emailHint}` : ""}. Enter it below to complete registration.`
              : "Email delivery is not configured yet. Use the setup code below to finish registration."}
          </p>
        </div>

        {otpError ? (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-3 text-sm text-red-700"
          >
            <MaterialIcon name="error" className="mt-0.5 shrink-0 text-[18px] text-red-600" />
            <span>{otpError}</span>
          </div>
        ) : null}
        {otpMessage && !otpError ? (
          <div
            role="status"
            className="flex items-start gap-2.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-3 text-sm text-emerald-800"
          >
            <MaterialIcon
              name="check_circle"
              className="mt-0.5 shrink-0 text-[18px] text-emerald-600"
            />
            <span>{otpMessage}</span>
          </div>
        ) : null}

        {setupCode ? (
          <div className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-3 text-sm text-amber-900">
            Setup code: <strong className="tracking-widest">{setupCode}</strong>
          </div>
        ) : null}

        <form
          action={otpAction}
          className="space-y-4"
          onSubmit={(event) => {
            const code = otpValue.replace(/\D/g, "").slice(0, 6);
            if (code.length !== 6) {
              event.preventDefault();
            }
          }}
        >
          <input type="hidden" name="otpCode" value={otpValue} />
          <OtpDigitInput
            idPrefix="register-otp"
            value={otpValue}
            disabled={busy}
            autoFocus
            onChange={(value) => {
              autoSubmittedFor.current = null;
              setOtpValue(value);
            }}
            onComplete={submitOtp}
          />
          <button
            type="submit"
            disabled={busy || otpValue.replace(/\D/g, "").length !== 6}
            className="flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white shadow-xs transition hover:bg-blue-700 focus:outline-none focus:ring-3 focus:ring-blue-600/30 disabled:cursor-not-allowed disabled:opacity-65"
          >
            {isOtpPending || isAutoSubmitting ? "Verifying..." : "Verify & complete registration"}
          </button>
        </form>

        <form action={resendAction}>
          <button
            type="submit"
            disabled={busy}
            className="text-sm font-semibold text-blue-700 hover:text-blue-800 disabled:opacity-60"
          >
            {isResending ? "Sending..." : "Resend code"}
          </button>
        </form>
      </div>
    );
  }

  return (
    <form action={registerAction} className="space-y-5" noValidate>
      <input type="hidden" name="next" value={returnTo} />
      <input type="hidden" name="phoneCountryCode" value={countryCode} />

      {registerState.error ? (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-3 text-sm text-red-700"
        >
          <MaterialIcon name="error" className="mt-0.5 shrink-0 text-[18px] text-red-600" />
          <span>{registerState.error}</span>
        </div>
      ) : null}

      <p className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-3 text-xs text-slate-600">
        Create a <strong>B2B Agent</strong> account. We will email a one-time code to verify your
        address, then an NGK admin will review your application before activation.
      </p>

      <div className="space-y-1.5">
        <label htmlFor="register-full-name" className="block text-sm font-medium text-slate-700">
          Name <span className="text-red-500" aria-hidden="true">
            *
          </span>
        </label>
        <input
          id="register-full-name"
          name="fullName"
          type="text"
          autoComplete="name"
          required
          disabled={isRegisterPending}
          placeholder="Your full name"
          className={fieldClassName}
        />
      </div>

      <div className="space-y-1.5">
        <label htmlFor="register-company" className="block text-sm font-medium text-slate-700">
          Company Name <span className="text-red-500" aria-hidden="true">
            *
          </span>
        </label>
        <input
          id="register-company"
          name="companyName"
          type="text"
          autoComplete="organization"
          required
          disabled={isRegisterPending}
          placeholder="Travel agency / company name"
          className={fieldClassName}
        />
      </div>

      <div className="space-y-1.5">
        <label htmlFor="register-phone" className="block text-sm font-medium text-slate-700">
          Contact Number <span className="text-red-500" aria-hidden="true">
            *
          </span>
        </label>
        <div className="flex h-11 items-stretch rounded-lg border border-slate-300 bg-white shadow-xs focus-within:border-blue-600 focus-within:ring-3 focus-within:ring-blue-600/15">
          <CountryCodeSelect
            compact
            value={countryCode}
            onChange={(opt) => setCountryCode(opt.code)}
          />
          <input
            id="register-phone"
            name="phoneNumber"
            type="tel"
            inputMode="numeric"
            autoComplete="tel-national"
            required
            disabled={isRegisterPending}
            placeholder="50 123 4567"
            maxLength={15}
            className="min-w-0 flex-1 rounded-r-lg bg-transparent px-3 text-sm text-slate-900 outline-none disabled:cursor-not-allowed disabled:opacity-70"
            onChange={(event) => {
              event.currentTarget.value = event.currentTarget.value.replace(/\D/g, "");
            }}
          />
        </div>
      </div>

      <div className="space-y-1.5">
        <label htmlFor="register-email" className="block text-sm font-medium text-slate-700">
          Email Address <span className="text-red-500" aria-hidden="true">
            *
          </span>
        </label>
        <input
          id="register-email"
          name="email"
          type="email"
          autoComplete="email"
          required
          disabled={isRegisterPending}
          placeholder="you@agency.com"
          className={fieldClassName}
        />
      </div>

      <button
        type="submit"
        disabled={isRegisterPending}
        className="flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white shadow-xs transition hover:bg-blue-700 focus:outline-none focus:ring-3 focus:ring-blue-600/30 disabled:cursor-not-allowed disabled:opacity-65"
      >
        {isRegisterPending ? (
          <>
            <span
              className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white"
              aria-hidden="true"
            />
            <span>Sending code...</span>
          </>
        ) : (
          "Continue"
        )}
      </button>
    </form>
  );
}
