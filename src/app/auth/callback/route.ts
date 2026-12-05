import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const ALLOWED_NEXT_PATHS = new Set<string>([
  "/admin/reset-password",
  "/admin/login",
  "/login",
  "/cmsadmin",
]);
const ALLOWED_OTP_TYPES = new Set<string>(["invite", "recovery", "signup", "email"]);

type AllowedOtpType = "invite" | "recovery" | "signup" | "email";

function resolveSafeNext(rawNext: string | null): string | null {
  if (rawNext === null || rawNext === "") {
    return "/admin/reset-password";
  }
  return ALLOWED_NEXT_PATHS.has(rawNext) ? rawNext : null;
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const url = new URL(request.url);
  const code = url.searchParams.get("code")?.trim() || null;
  const tokenHash = url.searchParams.get("token_hash")?.trim() || null;
  const rawType = url.searchParams.get("type")?.trim() || null;
  const rawNext = url.searchParams.get("next");

  const safeNext = resolveSafeNext(rawNext);
  if (!safeNext) {
    return NextResponse.redirect(new URL("/admin/login?error=invalid_link", url.origin));
  }

  const supabase = await createSupabaseServerClient();

  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) {
      return NextResponse.redirect(new URL("/login?error=invalid_link", url.origin));
    }
    // Email confirmation for B2B signup should not leave an active portal session.
    if (safeNext === "/login") {
      await supabase.auth.signOut();
      return NextResponse.redirect(
        new URL("/login?status=email_verified", url.origin),
      );
    }
    return NextResponse.redirect(new URL(safeNext, url.origin));
  }

  if (tokenHash && rawType && ALLOWED_OTP_TYPES.has(rawType)) {
    const otpType = rawType as AllowedOtpType;
    const { error } = await supabase.auth.verifyOtp({
      token_hash: tokenHash,
      type: otpType,
    });
    if (error) {
      return NextResponse.redirect(new URL("/login?error=invalid_link", url.origin));
    }
    if (safeNext === "/login" || otpType === "signup" || otpType === "email") {
      await supabase.auth.signOut();
      return NextResponse.redirect(
        new URL("/login?status=email_verified", url.origin),
      );
    }
    return NextResponse.redirect(new URL(safeNext, url.origin));
  }

  return NextResponse.redirect(new URL("/admin/login?error=invalid_link", url.origin));
}
