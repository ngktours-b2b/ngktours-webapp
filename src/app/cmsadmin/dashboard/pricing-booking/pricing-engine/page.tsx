import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { PricingEngineClient } from "@/components/cms/PricingEngineClient";
import { getCachedVerifiedCmsContext } from "@/lib/auth/staff-auth";
import { canViewPricingEngine } from "@/lib/engines/permissions";
import { loadPricingEngineOverview } from "@/lib/engines/pricing-engine-loader";
import { getCachedSupabaseServerClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Pricing Engine",
};

export default async function CmsPricingEnginePage() {
  const staff = await getCachedVerifiedCmsContext();

  if (!staff) {
    redirect("/cmsadmin");
  }

  if (!canViewPricingEngine(staff)) {
    return (
      <div className="mx-auto max-w-xl rounded-xl border border-rose-200 bg-white p-6 text-center shadow-xs">
        <h1 className="text-lg font-semibold text-slate-900">
          Permission Required
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          Your account does not have permission to access the Pricing Engine.
          Contact a Super Admin if you need{" "}
          <code className="font-mono text-xs">cms.content.manage</code> or{" "}
          <code className="font-mono text-xs">tms.tours.manage</code> access.
        </p>
        <Link
          href="/cmsadmin/dashboard"
          className="mt-4 inline-flex items-center rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
        >
          Back to Dashboard
        </Link>
      </div>
    );
  }

  const supabase = await getCachedSupabaseServerClient();
  const initialData = await loadPricingEngineOverview(supabase, staff);

  return <PricingEngineClient initialData={initialData} />;
}
