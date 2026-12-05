import type { Metadata } from "next";
import { redirect } from "next/navigation";

export const metadata: Metadata = {
  title: "Verify sign-in",
};

export const instant = false;

/**
 * OTP UI lives on /cmsadmin (same login chrome). This route only ensures a
 * challenge exists, then returns the user there.
 */
export default function VerifyOtpPage() {
  redirect("/auth/verify-otp/ensure");
}
