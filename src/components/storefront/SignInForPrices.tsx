"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { StorefrontLoginForm } from "@/components/auth/StorefrontLoginForm";
import { MaterialIcon } from "@/components/ui/MaterialIcon";

type Props = {
  className?: string;
  nextPath?: string;
  compact?: boolean;
  iconOnly?: boolean;
};

export function SignInForPrices({
  className,
  nextPath = "/login",
  compact = false,
  iconOnly = false,
}: Props) {
  const [open, setOpen] = useState(false);
  const [formKey, setFormKey] = useState(0);

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const openModal = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setOpen(true);
  };

  const modal =
    open && typeof document !== "undefined"
      ? createPortal(
          <div
            className="fixed inset-0 z-[1000] flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs"
            role="dialog"
            aria-modal="true"
            aria-labelledby="b2b-signin-modal-title"
            onClick={() => setOpen(false)}
          >
            <div
              className="relative w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="mb-4 flex items-start justify-between gap-3">
                <div>
                  <h2
                    id="b2b-signin-modal-title"
                    className="text-lg font-semibold text-slate-900"
                  >
                    Sign in to view prices
                  </h2>
                  <p className="mt-1 text-xs text-slate-500">
                    Prices are available to approved B2B agents and authorized staff.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Close sign-in dialog"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                >
                  <MaterialIcon name="close" className="!text-[20px]" />
                </button>
              </div>

              <StorefrontLoginForm
                key={formKey}
                returnTo={nextPath.startsWith("/login") ? "/" : nextPath}
                onResetToPassword={() => setFormKey((k) => k + 1)}
              />
            </div>
          </div>,
          document.body,
        )
      : null;

  if (iconOnly) {
    return (
      <>
        <button
          type="button"
          onClick={openModal}
          aria-label="Prices hidden — sign in to view prices"
          title="Sign in to view prices"
          className={
            className ??
            "inline-flex items-center justify-center rounded-md px-1.5 py-0.5 text-slate-500 transition-colors hover:bg-slate-100 hover:text-blue-600"
          }
        >
          <MaterialIcon name="visibility_off" className="!text-[20px]" />
        </button>
        {modal}
      </>
    );
  }

  if (compact) {
    return (
      <>
        <button
          type="button"
          onClick={openModal}
          className={
            className ??
            "inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-blue-600"
          }
        >
          <MaterialIcon name="visibility_off" className="!text-[16px]" />
          <span>Sign in for prices</span>
        </button>
        {modal}
      </>
    );
  }

  return (
    <div className={className}>
      <p className="text-sm text-slate-600">
        Prices are available to approved agents and staff.
      </p>
      <button
        type="button"
        onClick={openModal}
        className="btn mt-3 inline-flex items-center gap-2"
      >
        <MaterialIcon name="visibility_off" className="!text-[18px]" />
        <span>Sign in to view prices</span>
      </button>
      {modal}
    </div>
  );
}
