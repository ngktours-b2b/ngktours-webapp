import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database.types";
import type {
  SelectedTourExtraInput,
  TourDateEvaluationResult,
} from "@/types/booking-engine";
import { canViewStorefrontPrices } from "@/lib/auth/storefront-prices";
import type { VerifiedStorefrontUser } from "@/types/rbac";
import { checkServiceAvailability } from "@/lib/engines/availability/service";
import { quoteTourPricing } from "@/lib/engines/pricing/service";

export interface EvaluateTourDateInput {
  tourId: string;
  serviceDate: string; // YYYY-MM-DD
  adults: number;
  children: number;
  infants?: number;
  selectedExtras?: SelectedTourExtraInput[];
  now?: Date;
}

/**
 * Combined Availability + Pricing evaluation for a requested tour date.
 *
 * - Selecting an unavailable date blocks pricing/booking (`available: false, quote: null`).
 * - Respects `canViewStorefrontPrices(viewer)` so anonymous or unauthorized users
 *   never receive restricted pricing data.
 */
export async function evaluateTourDateAndPricing(
  supabase: SupabaseClient<Database>,
  input: EvaluateTourDateInput,
  viewer: VerifiedStorefrontUser | null | undefined,
): Promise<TourDateEvaluationResult> {
  const totalPax = Math.max(
    1,
    Math.trunc(input.adults) +
      Math.max(0, Math.trunc(input.children)) +
      Math.max(0, Math.trunc(input.infants ?? 0)),
  );

  const availability = await checkServiceAvailability(supabase, {
    serviceType: "tour",
    serviceId: input.tourId,
    serviceDate: input.serviceDate,
    requestedPax: totalPax,
    now: input.now,
  });

  if (!availability.available) {
    return {
      available: false,
      availability,
      quote: null,
    };
  }

  // Anonymous / unauthorized price protection: return availability only, never pricing
  if (!canViewStorefrontPrices(viewer)) {
    return {
      available: true,
      availability,
      quote: null,
    };
  }

  const quote = await quoteTourPricing(supabase, {
    tourId: input.tourId,
    serviceDate: input.serviceDate,
    adults: input.adults,
    children: input.children,
    infants: input.infants ?? 0,
    selectedExtras: input.selectedExtras,
  });

  return {
    available: true,
    availability,
    quote,
  };
}
