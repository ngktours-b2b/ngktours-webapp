"use client";

import { useState } from "react";
import { StorefrontLoginForm } from "@/components/auth/StorefrontLoginForm";
import { StorefrontRegisterForm } from "@/components/auth/StorefrontRegisterForm";

type AuthTab = "login" | "register";

type StorefrontAuthPanelProps = {
  /** Safe relative path to return to after successful auth. Defaults to "/". */
  returnTo?: string;
};

export function StorefrontAuthPanel({ returnTo = "/" }: StorefrontAuthPanelProps) {
  const [tab, setTab] = useState<AuthTab>("login");

  return (
    <div className="space-y-5">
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

      <div
        role="tabpanel"
        id={tab === "login" ? "auth-panel-login" : "auth-panel-register"}
        aria-labelledby={tab === "login" ? "auth-tab-login" : "auth-tab-register"}
      >
        {tab === "login" ? (
          <StorefrontLoginForm returnTo={returnTo} />
        ) : (
          <StorefrontRegisterForm returnTo={returnTo} />
        )}
      </div>
    </div>
  );
}
