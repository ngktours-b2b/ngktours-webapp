import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const ALLOWED_NEXT_PATHS = new Set<string>(["/admin/reset-password", "/admin/login"]);
const ALLOWED_OTP_TYPES = new Set<string>(["invite", "recovery"]);

type AllowedOtpType = "invite" | "recovery";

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
      return NextResponse.redirect(new URL("/admin/login?error=invalid_link", url.origin));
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
      return NextResponse.redirect(new URL("/admin/login?error=invalid_link", url.origin));
    }
    return NextResponse.redirect(new URL(safeNext, url.origin));
  }

  return NextResponse.redirect(new URL("/admin/login?error=invalid_link", url.origin));
}
