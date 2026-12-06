import { redirect } from "next/navigation";

/**
 * Legacy OTP ensure entry. MFA OTP now lives inline on /cmsadmin and /login
 * after Sign In (client state). This route always returns to storefront login.
 */
export async function GET() {
  redirect("/login");
}
