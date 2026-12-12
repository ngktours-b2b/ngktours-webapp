import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { BookingEngineClient } from "@/components/cms/BookingEngineClient";
import { getCachedVerifiedCmsContext } from "@/lib/auth/staff-auth";
import { loadBookingEngineOverview } from "@/lib/engines/booking-engine-loader";
import { canViewBookingEngine } from "@/lib/engines/permissions";
import { getCachedSupabaseServerClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Booking Engine",
};

export default async function CmsBookingEnginePage() {
  const staff = await getCachedVerifiedCmsContext();

  if (!staff) {
    redirect("/cmsadmin");
  }

  if (!canViewBookingEngine(staff)) {
    return (
      <div className="mx-auto max-w-xl rounded-xl border border-rose-200 bg-white p-6 text-center shadow-xs">
        <h1 className="text-lg font-semibold text-slate-900">
          Permission Required
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          Your account does not have permission to access the Booking Engine.
          Contact a Super Admin if you need{" "}
          <code className="font-mono text-xs">tms.bookings.manage</code> or{" "}
          <code className="font-mono text-xs">cms.content.manage</code> access.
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
  const initialData = await loadBookingEngineOverview(supabase, staff);

  return <BookingEngineClient initialData={initialData} />;
}
