import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { TourPricingAvailabilityClient } from "@/components/cms/tours/TourPricingAvailabilityClient";
import { getCachedVerifiedCmsContext } from "@/lib/auth/staff-auth";
import {
  canManageServiceAvailability,
  canManageServicePricing,
} from "@/lib/engines";
import { loadTourPricingAvailabilityState } from "@/lib/engines/tour-settings-loader";
import { getCachedSupabaseServerClient } from "@/lib/supabase/server";
import { parseUuid } from "@/lib/validation/cms";

export const metadata: Metadata = {
  title: "Tour Pricing & Availability",
};

export default async function CmsTourPricingAvailabilityPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const staff = await getCachedVerifiedCmsContext();
  if (!staff) {
    redirect("/cmsadmin");
  }

  if (
    !canManageServicePricing(staff, "tour") &&
    !canManageServiceAvailability(staff, "tour")
  ) {
    redirect("/cmsadmin/dashboard");
  }

  const { id } = await params;
  const parsedId = parseUuid(id, "Tour id");
  if (!parsedId.ok) {
    notFound();
  }

  const supabase = await getCachedSupabaseServerClient();
  const state = await loadTourPricingAvailabilityState(supabase, parsedId.data);

  if (!state.tour) {
    notFound();
  }

  const stateKey = [
    state.tour.id,
    state.pricingConfig?.version ?? 0,
    state.primaryRule?.id ?? "none",
    state.pricingLevels
      .map(
        (lvl) =>
          `${lvl.paxIndex}:${lvl.adultPriceMinor}:${lvl.childPriceMinor}:${lvl.infantPriceMinor}`,
      )
      .join("|"),
  ].join("::");

  return <TourPricingAvailabilityClient key={stateKey} initialState={state} />;
}
