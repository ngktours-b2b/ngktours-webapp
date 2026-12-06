"use client";

import Link from "next/link";
import { useCallback, useEffect, useId, useTransition } from "react";
import { clearStorefrontHalfSessionAction } from "@/app/(public)/login/actions";
import { StorefrontAuthPanel } from "@/components/auth/StorefrontAuthPanel";
import { MaterialIcon } from "@/components/ui/MaterialIcon";
import { BRAND_NAME } from "@/lib/brand";

type StorefrontAuthModalProps = {
  open: boolean;
  onClose: () => void;
  returnTo?: string;
};

export function StorefrontAuthModal({
  open,
  onClose,
  returnTo = "/",
}: StorefrontAuthModalProps) {
  const titleId = useId();
  const [isClosing, startClose] = useTransition();

  const handleClose = useCallback(() => {
    startClose(() => {
      void clearStorefrontHalfSessionAction().then(() => {
        onClose();
      });
    });
  }, [onClose, startClose]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") handleClose();
    };
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      document.removeEventListener("keydown", onKey);
    };
  }, [open, handleClose]);

  if (!open) return null;

  return (
    <div className="auth-modal-shell" role="dialog" aria-modal="true" aria-labelledby={titleId}>
      <button
        type="button"
        className="auth-modal-backdrop"
        aria-label="Close sign in"
        disabled={isClosing}
        onClick={handleClose}
      />

      <div className="auth-modal-panel">
        <div className="auth-modal-header">
          <div className="auth-modal-header-text">
            <span className="auth-modal-kicker">TMS Portal</span>
            <h2 id={titleId} className="auth-modal-title">
              Welcome to {BRAND_NAME}
            </h2>
            <p className="auth-modal-subtitle">
              Sign in or register as a B2B agent to continue.
            </p>
          </div>
        </div>

        <div className="auth-modal-body">
          <StorefrontAuthPanel returnTo={returnTo} onCancel={handleClose} />
          <p className="auth-modal-footnote">
            <MaterialIcon name="info" className="mt-0.5 shrink-0 text-[16px]" />
            <span>
              Looking for the CMS?{" "}
              <Link href="/cmsadmin" className="font-semibold text-blue-700 hover:underline">
                CMS Admin Sign In
              </Link>
            </span>
          </p>
        </div>
      </div>
    </div>
  );
}
