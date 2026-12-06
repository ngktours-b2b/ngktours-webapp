"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useTransition, type ReactNode } from "react";
import { clearStorefrontHalfSessionAction } from "@/app/(public)/login/actions";
import { MaterialIcon } from "@/components/ui/MaterialIcon";
import { BRAND_NAME } from "@/lib/brand";

type StorefrontLoginPageClientProps = {
  children: ReactNode;
};

export function StorefrontLoginPageClient({ children }: StorefrontLoginPageClientProps) {
  const router = useRouter();
  const [isClosing, startClose] = useTransition();

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 767px)");
    if (!mq.matches) return;

    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  const handleClose = () => {
    startClose(() => {
      void clearStorefrontHalfSessionAction().then(() => {
        router.push("/");
      });
    });
  };

  return (
    <div className="auth-page is-route md:container md:py-10 lg:py-16">
      <div className="auth-page-inner">
        <div className="auth-page-intro">
          <button
            type="button"
            className="auth-page-close"
            aria-label="Cancel sign in and go to home"
            disabled={isClosing}
            onClick={handleClose}
          >
            <MaterialIcon name="close" className="text-[22px]" />
          </button>
          <span className="auth-page-kicker">TMS Portal</span>
          <h1 className="auth-page-title">Welcome to {BRAND_NAME}</h1>
          <p className="auth-page-subtitle">
            Sign in with your TMS staff or B2B agent account, or register as a new B2B agent.
          </p>
        </div>

        <div className="auth-page-scroll">
          <div className="auth-page-card">{children}</div>
          <p className="auth-page-footnote">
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
