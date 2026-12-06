"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, useTransition } from "react";
import {
  clearStorefrontHalfSessionAction,
  clearStorefrontRegisterChallengeAction,
} from "@/app/(public)/login/actions";
import { StorefrontLoginForm } from "@/components/auth/StorefrontLoginForm";
import { StorefrontRegisterForm } from "@/components/auth/StorefrontRegisterForm";
import { MaterialIcon } from "@/components/ui/MaterialIcon";

type AuthTab = "login" | "register";

type StorefrontAuthPanelProps = {
  /** Safe relative path to return to after successful auth. Defaults to "/". */
  returnTo?: string;
  /** Optional cancel handler for OTP close (e.g. dismiss mobile modal). */
  onCancel?: () => void;
};

export function StorefrontAuthPanel({
  returnTo = "/",
  onCancel,
}: StorefrontAuthPanelProps) {
  const router = useRouter();
  const [tab, setTab] = useState<AuthTab>("login");
  const [loginStep, setLoginStep] = useState<"password" | "otp">("password");
  const [registerStep, setRegisterStep] = useState<"form" | "otp" | "done">("form");
  const [loginFormKey, setLoginFormKey] = useState(0);
  const [registerFormKey, setRegisterFormKey] = useState(0);
  const [isClosing, startClose] = useTransition();

  const onLoginStepChange = useCallback((step: "password" | "otp") => {
    setLoginStep(step);
  }, []);

  const onRegisterStepChange = useCallback((step: "form" | "otp" | "done") => {
    setRegisterStep(step);
  }, []);

  const resetToPasswordLogin = useCallback(() => {
    setLoginStep("password");
    setRegisterStep("form");
    setTab("login");
    setLoginFormKey((key) => key + 1);
    setRegisterFormKey((key) => key + 1);
  }, []);

  const resetRegisterForm = useCallback(() => {
    setRegisterStep("form");
    setRegisterFormKey((key) => key + 1);
  }, []);

  const handleCancel = useCallback(() => {
    startClose(() => {
      void Promise.all([
        clearStorefrontHalfSessionAction(),
        clearStorefrontRegisterChallengeAction(),
      ]).then(() => {
        resetToPasswordLogin();
        if (onCancel) {
          onCancel();
          return;
        }
        router.push("/");
      });
    });
  }, [onCancel, resetToPasswordLogin, router, startClose]);

  // Every time this panel opens, drop leftover OTP half-sessions and show password.
  useEffect(() => {
    const startFresh = () => {
      void clearStorefrontHalfSessionAction();
      void clearStorefrontRegisterChallengeAction();
      resetToPasswordLogin();
    };

    startFresh();

    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) startFresh();
    };
    window.addEventListener("pageshow", onPageShow);
    return () => window.removeEventListener("pageshow", onPageShow);
  }, [resetToPasswordLogin]);

  const showTabs = loginStep === "password" && registerStep === "form";
  const showRegister =
    (tab === "register" || registerStep === "otp" || registerStep === "done") &&
    loginStep !== "otp";

  return (
    <div className="auth-form-shell">
      <button
        type="button"
        className="auth-form-close"
        onClick={handleCancel}
        disabled={isClosing}
        aria-label="Cancel sign in and go to home"
      >
        <MaterialIcon name="close" className="text-[14px]" />
      </button>

      <div className="space-y-5">
        {showTabs ? (
          <div
            role="tablist"
            aria-label="Authentication"
            className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1"
          >
            <button
              type="button"
              role="tab"
              id="auth-tab-login"
              aria-selected={tab === "login"}
              aria-controls="auth-panel-login"
              onClick={() => setTab("login")}
              className={`rounded-lg px-3 py-2.5 text-sm font-semibold transition ${
                tab === "login"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-500 hover:text-slate-800"
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              role="tab"
              id="auth-tab-register"
              aria-selected={tab === "register"}
              aria-controls="auth-panel-register"
              onClick={() => setTab("register")}
              className={`rounded-lg px-3 py-2.5 text-sm font-semibold transition ${
                tab === "register"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-500 hover:text-slate-800"
              }`}
            >
              Register
            </button>
          </div>
        ) : null}

        <div
          role="tabpanel"
          id={showRegister ? "auth-panel-register" : "auth-panel-login"}
          aria-labelledby={showRegister ? "auth-tab-register" : "auth-tab-login"}
        >
          {showRegister ? (
            <StorefrontRegisterForm
              key={registerFormKey}
              returnTo={returnTo}
              onStepChange={onRegisterStepChange}
              onResetToForm={resetRegisterForm}
              onGoToSignIn={resetToPasswordLogin}
            />
          ) : (
            <StorefrontLoginForm
              key={loginFormKey}
              returnTo={returnTo}
              onStepChange={onLoginStepChange}
              onResetToPassword={resetToPasswordLogin}
            />
          )}
        </div>
      </div>
    </div>
  );
}
