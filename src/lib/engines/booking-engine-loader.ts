import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database.types";
import type { VerifiedStaffContext } from "@/types/rbac";
import {
  canManageBookingPayments,
  canManageBookings,
  canManageEngineDefaults,
  canViewBulkPriceEditor,
  canViewPricingEngine,
} from "@/lib/engines/permissions";
import type { BookingEngineOverviewData } from "@/lib/engines/booking-engine-overview";
import { loadPricingAvailabilitySettings } from "@/lib/engines/settings-loader";

function isMissingRelationError(
  error: { code?: string; message?: string } | null,
): boolean {
  if (!error) return false;
  return (
    error.code === "42P01" ||
    error.code === "PGRST205" ||
    error.code === "42703" ||
    Boolean(error.message && error.message.includes("does not exist"))
  );
}

/**
 * Loads live Booking Engine defaults and cancellation-window metadata through
 * the verified caller's SSR Supabase session (RLS enforced; no service_role).
 * Does not fabricate booking records or statistics.
 */
export async function loadBookingEngineOverview(
  supabase: SupabaseClient<Database>,
  staff: VerifiedStaffContext,
): Promise<BookingEngineOverviewData> {
  const permissions = {
    canManageGlobalDefaults: canManageEngineDefaults(staff),
    canViewPricingEngine: canViewPricingEngine(staff),
    canViewBulkPriceEditor: canViewBulkPriceEditor(staff),
    canManageBookings: canManageBookings(staff),
    canManageBookingPayments: canManageBookingPayments(staff),
  };

  const [settingsState, overrideCountRes] = await Promise.all([
    loadPricingAvailabilitySettings(supabase),
    supabase
      .from("cancellation_policy_windows")
      .select("id", { count: "exact", head: true })
      .eq("owner_type", "service_override")
      .eq("is_active", true),
  ]);

  const migrationPending =
    settingsState.migrationPending ||
    isMissingRelationError(overrideCountRes.error);

  const loadError =
    overrideCountRes.error && !isMissingRelationError(overrideCountRes.error)
      ? "Some cancellation override metadata could not be loaded. Refresh or check permissions."
      : null;

  const gd = settingsState.globalDefaults;

  return {
    migrationPending,
    loadError,
    globalDefaults: {
      baseCurrency: gd.baseCurrency,
      defaultTimezone: gd.defaultTimezone,
      defaultConfirmationMode: gd.defaultConfirmationMode,
      defaultHoldMinutes: gd.defaultHoldMinutes,
      defaultCutoffHours: gd.defaultCutoffHours,
      defaultIsRefundable: gd.defaultIsRefundable,
      updatedAt: gd.updatedAt,
    },
    globalCancellationWindows: settingsState.cancellationWindows,
    serviceCancellationOverrideCount: overrideCountRes.count ?? 0,
    permissions,
  };
}
