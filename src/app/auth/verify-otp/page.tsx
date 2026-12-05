import type { Metadata } from "next";
import { Suspense } from "react";
import { VerifyOtpForm } from "@/components/auth/VerifyOtpForm";
import "@/styles/pages/auth/auth.css";

export const metadata: Metadata = {
  title: "Verify sign-in",
};

export default function VerifyOtpPage() {
  return (
    <main className="auth-page">
      <div className="auth-card">
        <h1 className="auth-title">Verify your sign-in</h1>
        <p className="auth-subtitle">
          Enter the 6-digit code we emailed you to finish signing in.
        </p>
        <Suspense fallback={<div className="h-24 animate-pulse rounded-xl bg-slate-100" />}>
          <VerifyOtpForm />
        </Suspense>
      </div>
    </main>
  );
}
