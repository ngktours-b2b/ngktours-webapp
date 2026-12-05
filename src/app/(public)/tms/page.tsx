import { redirect } from "next/navigation";
import { Suspense } from "react";
import { getVerifiedStorefrontUserContext } from "@/lib/auth/staff-auth";
import { getStorefrontDashboardPath } from "@/lib/auth/storefront-paths";
import { createSupabaseServerClient } from "@/lib/supabase/server";

async function LegacyTmsRedirect(): Promise<never> {
  const supabase = await createSupabaseServerClient();
  const user = await getVerifiedStorefrontUserContext(supabase);

  if (!user) {
    redirect("/login?next=/dashboard");
  }

  redirect(getStorefrontDashboardPath(user.accountType));
}

export default function LegacyTmsRedirectPage() {
  return (
    <Suspense fallback={null}>
      <LegacyTmsRedirect />
    </Suspense>
  );
}
