import type { EngineServiceType } from "@/types/booking-engine";
import type {
  PermissionCode,
  VerifiedStaffContext,
  VerifiedStorefrontUser,
} from "@/types/rbac";
import { canViewStorefrontPrices } from "@/lib/auth/storefront-prices";

const SERVICE_MANAGE_PERMISSIONS: Record<EngineServiceType, PermissionCode> = {
  tour: "tms.tours.manage",
  package: "tms.packages.manage",
  hotel: "tms.hotels.manage",
  transfer: "tms.transfers.manage",
};

function isSuperAdmin(
  actor: VerifiedStaffContext | VerifiedStorefrontUser | null | undefined,
): boolean {
  return Boolean(actor && actor.roleSlugs.includes("super_admin"));
}

/**
 * Authorizes managing global pricing / availability / booking defaults.
 * Reuses existing `cms.content.manage` and `tms.tours.manage` permissions.
 */
export function canManageEngineDefaults(
  staff: VerifiedStaffContext | null | undefined,
): boolean {
  if (!staff || staff.status !== "active" || staff.accountType !== "staff") {
    return false;
  }
  if (isSuperAdmin(staff)) return true;
  return (
    staff.permissions.includes("cms.content.manage") ||
    staff.permissions.includes("tms.tours.manage")
  );
}

/**
 * Category-aware authorization for pricing configuration & rules.
 * Tour pricing is gated by `tms.tours.manage` (or CMS `cms.content.manage` / `super_admin`).
 * Other categories use their respective `tms.<category>.manage` permission.
 */
export function canManageServicePricing(
  staff: VerifiedStaffContext | null | undefined,
  serviceType: EngineServiceType,
): boolean {
  if (!staff || staff.status !== "active" || staff.accountType !== "staff") {
    return false;
  }
  if (isSuperAdmin(staff)) return true;
  const requiredPerm = SERVICE_MANAGE_PERMISSIONS[serviceType];
  return (
    staff.permissions.includes(requiredPerm) ||
    staff.permissions.includes("cms.content.manage")
  );
}

/**
 * Category-aware authorization for availability configuration & rules.
 */
export function canManageServiceAvailability(
  staff: VerifiedStaffContext | null | undefined,
  serviceType: EngineServiceType,
): boolean {
  return canManageServicePricing(staff, serviceType);
}

/**
 * Authorizes viewing all bookings across channels (staff operational read).
 */
export function canReadAllBookings(
  staff: VerifiedStaffContext | null | undefined,
): boolean {
  if (!staff || staff.status !== "active" || staff.accountType !== "staff") {
    return false;
  }
  if (isSuperAdmin(staff)) return true;
  return (
    staff.permissions.includes("tms.bookings.read") ||
    staff.permissions.includes("tms.bookings.manage") ||
    staff.permissions.includes("tms.accounts.read") ||
    staff.permissions.includes("tms.accounts.manage")
  );
}

/**
 * Authorizes mutating booking status (confirm, cancel, complete, no-show, etc.).
 */
export function canManageBookings(
  staff: VerifiedStaffContext | null | undefined,
): boolean {
  if (!staff || staff.status !== "active" || staff.accountType !== "staff") {
    return false;
  }
  if (isSuperAdmin(staff)) return true;
  return staff.permissions.includes("tms.bookings.manage");
}

/**
 * Authorizes mutating payment status independently from booking status.
 */
export function canManageBookingPayments(
  staff: VerifiedStaffContext | null | undefined,
): boolean {
  if (!staff || staff.status !== "active" || staff.accountType !== "staff") {
    return false;
  }
  if (isSuperAdmin(staff)) return true;
  return (
    staff.permissions.includes("tms.bookings.manage") ||
    staff.permissions.includes("tms.accounts.manage")
  );
}

/**
 * Storefront / B2B price visibility gate reused from existing B2B ACL.
 */
export function canAccessPricingQuotes(
  user: VerifiedStorefrontUser | null | undefined,
): boolean {
  return canViewStorefrontPrices(user);
}

/**
 * Authorizes viewing the Bulk Price Editor and submission list.
 */
export function canViewBulkPriceEditor(
  staff: VerifiedStaffContext | null | undefined,
): boolean {
  if (!staff || staff.status !== "active" || staff.accountType !== "staff") {
    return false;
  }
  if (isSuperAdmin(staff)) return true;
  return (
    staff.permissions.includes("cms.bulk_pricing.view") ||
    staff.permissions.includes("cms.bulk_pricing.edit") ||
    staff.permissions.includes("cms.bulk_pricing.review") ||
    staff.permissions.includes("tms.tours.manage")
  );
}

/**
 * Authorizes creating, editing, and submitting bulk price drafts.
 */
export function canEditBulkPriceDrafts(
  staff: VerifiedStaffContext | null | undefined,
): boolean {
  if (!staff || staff.status !== "active" || staff.accountType !== "staff") {
    return false;
  }
  if (isSuperAdmin(staff)) return true;
  return staff.permissions.includes("cms.bulk_pricing.edit");
}

/**
 * Authorizes approving or rejecting submitted bulk price changes.
 * Restricted to Super Admin or explicitly granted `cms.bulk_pricing.review`.
 */
export function canReviewBulkPriceSubmissions(
  staff: VerifiedStaffContext | null | undefined,
): boolean {
  if (!staff || staff.status !== "active" || staff.accountType !== "staff") {
    return false;
  }
  if (isSuperAdmin(staff)) return true;
  return staff.permissions.includes("cms.bulk_pricing.review");
}

/**
 * Authorizes viewing the CMS Pricing Engine management interface.
 * Reuses existing `cms.content.manage` and `tms.tours.manage` permissions
 * (plus Super Admin).
 */
export function canViewPricingEngine(
  staff: VerifiedStaffContext | null | undefined,
): boolean {
  if (!staff || staff.status !== "active" || staff.accountType !== "staff") {
    return false;
  }
  if (isSuperAdmin(staff)) return true;
  return (
    staff.permissions.includes("cms.content.manage") ||
    staff.permissions.includes("tms.tours.manage")
  );
}

/**
 * Authorizes viewing the CMS Booking Engine management interface.
 * Reuses existing `tms.bookings.manage` and `cms.content.manage` permissions
 * (plus Super Admin), matching the Price & Booking Engine sidebar gate.
 */
export function canViewBookingEngine(
  staff: VerifiedStaffContext | null | undefined,
): boolean {
  if (!staff || staff.status !== "active" || staff.accountType !== "staff") {
    return false;
  }
  if (isSuperAdmin(staff)) return true;
  return (
    staff.permissions.includes("tms.bookings.manage") ||
    staff.permissions.includes("cms.content.manage")
  );
}
