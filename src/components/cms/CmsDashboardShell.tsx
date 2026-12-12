"use client";

import { BrandLogo } from "@/components/branding/BrandLogo";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, useTransition, type CSSProperties, type MouseEvent, type ReactNode } from "react";
import { signOutCmsAction } from "@/app/cmsadmin/actions";
import { MaterialIcon } from "@/components/ui/MaterialIcon";
import { DEFAULT_BRANDING } from "@/lib/brand";
import type { BrandingSettings } from "@/types/branding";
import type { VerifiedStaffContext } from "@/types/rbac";

function CmsNavSpinner({ className = "" }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`inline-block h-3.5 w-3.5 shrink-0 animate-spin rounded-full border-2 border-blue-200 border-t-blue-600 ${className}`}
    />
  );
}

type CmsDashboardShellProps = {
  staff: VerifiedStaffContext;
  branding?: BrandingSettings;
  typographyStyle?: CSSProperties;
  children: ReactNode;
};

type SubNavItem = {
  label: string;
  href: string;
  requiredAnyPermissions?: string[];
};

type PlannedNavItem = {
  label: string;
  icon: string;
  requiredAnyPermissions?: string[];
};

const USER_MANAGEMENT_SUBMENU: SubNavItem[] = [
  {
    label: "All Users",
    href: "/cmsadmin/dashboard/users",
    requiredAnyPermissions: ["users.read", "users.manage"],
  },
  {
    label: "Roles & RBAC",
    href: "/cmsadmin/dashboard/rbac",
    requiredAnyPermissions: ["roles.read", "roles.manage"],
  },
];

const CMS_CONTENT_SUBMENU: SubNavItem[] = [
  {
    label: "Branding",
    href: "/cmsadmin/dashboard/content/branding",
    requiredAnyPermissions: [
      "cms.branding.manage",
      "cms.content.manage",
      "cms.pages.manage",
      "cms.blog.manage",
    ],
  },
  {
    label: "Pages",
    href: "/cmsadmin/dashboard/content/pages",
    requiredAnyPermissions: ["cms.pages.manage"],
  },
  {
    label: "Destinations",
    href: "/cmsadmin/dashboard/content/destinations",
    requiredAnyPermissions: ["cms.destinations.manage"],
  },
];

const TOURS_MANAGER_SUBMENU: SubNavItem[] = [
  {
    label: "Tours",
    href: "/cmsadmin/dashboard/content/tours",
    requiredAnyPermissions: ["cms.content.manage"],
  },
  {
    label: "Tours Setting",
    href: "/cmsadmin/dashboard/content/tours-master",
    requiredAnyPermissions: ["cms.content.manage"],
  },
];

const GLOBAL_ITEMS_SUBMENU: SubNavItem[] = [
  {
    label: "Countries",
    href: "/cmsadmin/dashboard/global-items/countries",
    requiredAnyPermissions: [
      "cms.global_items.manage",
      "users.manage",
      "roles.manage",
    ],
  },
];

const SETTINGS_SUBMENU: SubNavItem[] = [
  {
    label: "Database",
    href: "/cmsadmin/dashboard/settings/database",
    // Super Admin / Admin only (enforced in page); keep visible for elevated staff.
    requiredAnyPermissions: ["users.manage", "roles.manage", "cms.content.manage"],
  },
  {
    label: "SMTP / Email",
    href: "/cmsadmin/dashboard/settings/smtp",
    requiredAnyPermissions: ["cms.smtp.manage"],
  },
  {
    label: "Upstash Redis",
    href: "/cmsadmin/dashboard/settings/upstash",
    // Visible for Admin/Super Admin even if cms.upstash.manage is not seeded yet.
    requiredAnyPermissions: [
      "cms.upstash.manage",
      "users.manage",
      "roles.manage",
    ],
  },
  {
    label: "Languages & Currencies",
    href: "/cmsadmin/dashboard/settings/locales",
    requiredAnyPermissions: ["cms.locales.manage", "users.manage", "roles.manage"],
  },
  {
    label: "Typography",
    href: "/cmsadmin/dashboard/settings/typography",
    requiredAnyPermissions: ["cms.typography.manage"],
  },
  {
    label: "Search Filters",
    href: "/cmsadmin/dashboard/settings/search-filters",
    requiredAnyPermissions: [
      "cms.search_filters.manage",
      "users.manage",
      "roles.manage",
    ],
  },
  {
    label: "Storage Settings",
    href: "/cmsadmin/dashboard/settings/media-storage",
    requiredAnyPermissions: ["cms.media.manage", "cms.content.manage"],
  },
  {
    label: "Media Gallery",
    href: "/cmsadmin/dashboard/settings/media-gallery",
    requiredAnyPermissions: ["cms.media.manage", "cms.content.manage"],
  },
];

const PRICE_BOOKING_ENGINE_UPCOMING_SUBMENU: Array<{
  label: string;
  href?: string;
  requiredAnyPermissions?: string[];
}> = [
  {
    label: "Dashboard",
    href: "/cmsadmin/dashboard/pricing-booking/dashboard",
    requiredAnyPermissions: [
      "tms.bookings.read",
      "tms.bookings.manage",
      "tms.accounts.read",
      "tms.accounts.manage",
    ],
  },
  {
    label: "Pricing Engine",
    href: "/cmsadmin/dashboard/pricing-booking/pricing-engine",
    requiredAnyPermissions: ["cms.content.manage", "tms.tours.manage"],
  },
  {
    label: "Bulk Price Editor",
    href: "/cmsadmin/dashboard/pricing-booking/bulk-price-editor",
    requiredAnyPermissions: [
      "cms.bulk_pricing.view",
      "cms.bulk_pricing.edit",
      "cms.bulk_pricing.review",
      "tms.tours.manage",
    ],
  },
  {
    label: "Booking Engine",
    href: "/cmsadmin/dashboard/pricing-booking/booking-engine",
    requiredAnyPermissions: ["tms.bookings.manage", "cms.content.manage"],
  },
];

const BOOKING_ENGINE_SETTINGS_SUBMENU: SubNavItem[] = [
  {
    label: "Pricing & Availability Settings",
    href: "/cmsadmin/dashboard/settings/pricing-availability",
    requiredAnyPermissions: ["cms.content.manage", "tms.tours.manage"],
  },
];

const UPCOMING_MODULES: PlannedNavItem[] = [
  {
    label: "Tours & Packages",
    icon: "explore",
    requiredAnyPermissions: ["tms.tours.manage", "tms.packages.manage"],
  },
  {
    label: "Hotels & Transfers",
    icon: "hotel",
    requiredAnyPermissions: ["tms.hotels.manage", "tms.transfers.manage"],
  },
  {
    label: "Agent Management",
    icon: "business_center",
    requiredAnyPermissions: ["agents.manage"],
  },
  {
    label: "Reports & ERP",
    icon: "analytics",
    requiredAnyPermissions: ["erp.reports.read", "erp.records.manage"],
  },
];

function hasAnyPermission(staff: VerifiedStaffContext, required?: string[]): boolean {
  if (!required || required.length === 0) return true;
  if (staff.roleSlugs.includes("super_admin")) return true;
  return required.some((perm) => staff.permissions.includes(perm));
}

function getInitials(fullName: string, email: string): string {
  const source = fullName.trim() || email.trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0] ?? ""}${parts[1][0] ?? ""}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

function getHeaderTitle(pathname: string): string {
  if (pathname.startsWith("/cmsadmin/dashboard/settings/database")) {
    return "Database Settings";
  }
  if (pathname.startsWith("/cmsadmin/dashboard/settings/smtp")) {
    return "SMTP / Email";
  }
  if (pathname.startsWith("/cmsadmin/dashboard/settings/upstash")) {
    return "Upstash Redis";
  }
  if (pathname.startsWith("/cmsadmin/dashboard/settings/locales")) {
    return "Languages & Currencies";
  }
  if (pathname.startsWith("/cmsadmin/dashboard/pricing-booking/dashboard")) {
    return "Booking Engine Dashboard";
  }
  if (pathname.startsWith("/cmsadmin/dashboard/pricing-booking/booking-engine")) {
    return "Booking Engine";
  }
  if (pathname.startsWith("/cmsadmin/dashboard/pricing-booking/pricing-engine")) {
    return "Pricing Engine";
  }
  if (pathname.startsWith("/cmsadmin/dashboard/pricing-booking/bulk-price-editor")) {
    return "Bulk Price Editor";
  }
  if (pathname.startsWith("/cmsadmin/dashboard/settings/pricing-availability")) {
    return "Pricing & Availability Settings";
  }
  if (pathname.startsWith("/cmsadmin/dashboard/settings/search-filters")) {
    return "Search Filters";
  }
  if (pathname.startsWith("/cmsadmin/dashboard/settings/media-storage")) {
    return "Storage Settings";
  }
  if (pathname.startsWith("/cmsadmin/dashboard/settings/media-gallery")) {
    return "Media Gallery";
  }
  if (pathname.startsWith("/cmsadmin/dashboard/settings")) return "Settings";
  if (pathname.startsWith("/cmsadmin/dashboard/global-items/countries")) {
    return "Countries";
  }
  if (pathname.startsWith("/cmsadmin/dashboard/global-items")) {
    return "Global Items";
  }
  if (pathname.startsWith("/cmsadmin/dashboard/content/branding")) return "Branding";
  if (pathname.match(/^\/cmsadmin\/dashboard\/content\/pages\/[^/]+/)) {
    return "Page Editor";
  }
  if (pathname.startsWith("/cmsadmin/dashboard/content/pages")) return "Pages";
  if (pathname.startsWith("/cmsadmin/dashboard/content/destinations")) {
    return "Destinations";
  }
  if (pathname.startsWith("/cmsadmin/dashboard/content/tours-manager")) {
    return "Tours Manager";
  }
  if (pathname.startsWith("/cmsadmin/dashboard/content/tours-master")) {
    return "Tours Setting";
  }
  if (pathname.startsWith("/cmsadmin/dashboard/content/tours/new")) {
    return "Create Tour";
  }
  if (
    pathname.match(
      /^\/cmsadmin\/dashboard\/content\/tours\/[^/]+\/pricing-availability/,
    )
  ) {
    return "Tour Pricing & Availability";
  }
  if (pathname.match(/^\/cmsadmin\/dashboard\/content\/tours\/[^/]+/)) {
    return "Tour Pricing & Availability";
  }
  if (pathname.startsWith("/cmsadmin/dashboard/content/tours")) {
    return "Tours";
  }
  if (pathname.startsWith("/cmsadmin/dashboard/content")) return "CMS Content";
  if (pathname.startsWith("/cmsadmin/dashboard/users")) return "User Management";
  if (pathname.startsWith("/cmsadmin/dashboard/rbac")) return "Roles & RBAC";
  return "Dashboard";
}

export function CmsDashboardShell({
  staff,
  branding = DEFAULT_BRANDING,
  typographyStyle,
  children,
}: CmsDashboardShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [isNavTransitionPending, startNavTransition] = useTransition();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [pendingHref, setPendingHref] = useState<string | null>(null);

  const isInUserManagement =
    pathname.startsWith("/cmsadmin/dashboard/users") ||
    pathname.startsWith("/cmsadmin/dashboard/rbac");
  const isInToursManager =
    pathname.startsWith("/cmsadmin/dashboard/content/tours");
  const isInServiceManager = isInToursManager;
  const isInCmsContent =
    pathname.startsWith("/cmsadmin/dashboard/content") && !isInToursManager;
  const isInGlobalItems = pathname.startsWith("/cmsadmin/dashboard/global-items");
  const isInPriceBookingEngine =
    pathname.startsWith("/cmsadmin/dashboard/settings/pricing-availability") ||
    pathname.startsWith("/cmsadmin/dashboard/pricing-booking");
  const isInSettings =
    pathname.startsWith("/cmsadmin/dashboard/settings") && !isInPriceBookingEngine;

  const [userMgmtExpanded, setUserMgmtExpanded] = useState(isInUserManagement);
  const [cmsContentExpanded, setCmsContentExpanded] = useState(isInCmsContent);
  const [serviceManagerExpanded, setServiceManagerExpanded] = useState(
    isInServiceManager,
  );
  const [toursManagerExpanded, setToursManagerExpanded] = useState(
    isInToursManager,
  );
  const [globalItemsExpanded, setGlobalItemsExpanded] = useState(isInGlobalItems);
  const [priceBookingExpanded, setPriceBookingExpanded] = useState(
    isInPriceBookingEngine,
  );
  const [settingsExpanded, setSettingsExpanded] = useState(isInSettings);

  const isRouteActive = (href: string) =>
    href === "/cmsadmin/dashboard"
      ? pathname === href
      : pathname === href || pathname.startsWith(`${href}/`);

  const prefetchNav = (href: string) => {
    if (!isRouteActive(href)) {
      router.prefetch(href);
    }
  };

  const navigateTo = (href: string, event?: MouseEvent<HTMLAnchorElement>) => {
    if (isRouteActive(href)) {
      event?.preventDefault();
      setMobileMenuOpen(false);
      return;
    }

    // Drive navigation through a transition so pending UI lasts until the RSC page settles.
    event?.preventDefault();
    setPendingHref(href);
    setMobileMenuOpen(false);
    startNavTransition(() => {
      router.push(href);
    });
  };

  const isPageLoading = isNavTransitionPending && pendingHref !== null;
  const isNavPending = (href: string) => isPageLoading && pendingHref === href;

  const displayName = staff.fullName.trim() || staff.email;
  const initials = getInitials(staff.fullName, staff.email);

  const visibleUserSubmenu = USER_MANAGEMENT_SUBMENU.filter((item) =>
    hasAnyPermission(staff, item.requiredAnyPermissions),
  );
  const visibleCmsContentSubmenu = CMS_CONTENT_SUBMENU.filter((item) =>
    hasAnyPermission(staff, item.requiredAnyPermissions),
  );
  const visibleToursManagerSubmenu = TOURS_MANAGER_SUBMENU.filter((item) =>
    hasAnyPermission(staff, item.requiredAnyPermissions),
  );
  const showServiceManager = visibleToursManagerSubmenu.length > 0;
  const visibleGlobalItemsSubmenu = GLOBAL_ITEMS_SUBMENU.filter((item) =>
    hasAnyPermission(staff, item.requiredAnyPermissions),
  );
  const visiblePriceBookingUpcoming = PRICE_BOOKING_ENGINE_UPCOMING_SUBMENU.filter((item) =>
    hasAnyPermission(staff, item.requiredAnyPermissions),
  );
  const visibleBookingEngineSettings = BOOKING_ENGINE_SETTINGS_SUBMENU.filter(
    (item) => hasAnyPermission(staff, item.requiredAnyPermissions),
  );
  const showPriceBookingEngine =
    visiblePriceBookingUpcoming.length > 0 ||
    visibleBookingEngineSettings.length > 0;
  const visibleSettingsSubmenu = SETTINGS_SUBMENU.filter((item) =>
    hasAnyPermission(staff, item.requiredAnyPermissions),
  );
  const visibleUpcomingItems = UPCOMING_MODULES.filter((item) =>
    hasAnyPermission(staff, item.requiredAnyPermissions),
  );

  const isDashboardActive = isRouteActive("/cmsadmin/dashboard");
  const userSubmenuOpen = userMgmtExpanded || isInUserManagement;
  const cmsContentSubmenuOpen = cmsContentExpanded || isInCmsContent;
  const serviceManagerSubmenuOpen = serviceManagerExpanded || isInServiceManager;
  const toursManagerSubmenuOpen = toursManagerExpanded || isInToursManager;
  const globalItemsSubmenuOpen = globalItemsExpanded || isInGlobalItems;
  const priceBookingSubmenuOpen = priceBookingExpanded || isInPriceBookingEngine;
  const settingsSubmenuOpen = settingsExpanded || isInSettings;

  const sidebarNav = (
    <div className="flex h-full flex-col">
      <div className="flex h-16 items-center justify-between border-b border-slate-200 px-5">
        <Link
          href="/cmsadmin/dashboard"
          className="flex items-center gap-2.5"
          onClick={(event) => navigateTo("/cmsadmin/dashboard", event)}
        >
          <BrandLogo
            branding={branding}
            src={branding.logoCmsPath}
            size={branding.logoCmsSize}
            freeHeightPx={branding.logoCmsFreeHeightPx}
            priority
            maxWidthPx={120}
          />
          <span className="rounded-md bg-blue-50 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-blue-700">
            CMS
          </span>
        </Link>

        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          aria-label="Close navigation menu"
          className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-700 lg:hidden"
        >
          <MaterialIcon name="close" className="text-[20px]" />
        </button>
      </div>

      <nav aria-label="CMS navigation" className="flex-1 space-y-6 overflow-y-auto px-4 py-5">
        <div>
          <p className="mb-2 px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Menu
          </p>
          <ul className="space-y-1">
            <li>
              <Link
                href="/cmsadmin/dashboard"
                prefetch
                aria-current={isDashboardActive ? "page" : undefined}
                aria-busy={isNavPending("/cmsadmin/dashboard") || undefined}
                onMouseEnter={() => prefetchNav("/cmsadmin/dashboard")}
                onFocus={() => prefetchNav("/cmsadmin/dashboard")}
                onClick={(event) => navigateTo("/cmsadmin/dashboard", event)}
                className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition ${
                  isDashboardActive || isNavPending("/cmsadmin/dashboard")
                    ? "bg-blue-50 font-semibold text-blue-700"
                    : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                }`}
              >
                <MaterialIcon
                  name="dashboard"
                  className={`text-[20px] ${
                    isDashboardActive || isNavPending("/cmsadmin/dashboard")
                      ? "text-blue-600"
                      : "text-slate-400"
                  }`}
                />
                <span className="flex-1">Dashboard</span>
                {isNavPending("/cmsadmin/dashboard") ? <CmsNavSpinner /> : null}
              </Link>
            </li>

            {visibleUserSubmenu.length > 0 ? (
              <li>
                <button
                  type="button"
                  onClick={() => setUserMgmtExpanded((prev) => !prev)}
                  aria-expanded={userSubmenuOpen}
                  className={`flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition ${
                    isInUserManagement
                      ? "bg-blue-50 font-semibold text-blue-700"
                      : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                  }`}
                >
                  <span className="flex items-center gap-3">
                    <MaterialIcon
                      name="group"
                      className={`text-[20px] ${isInUserManagement ? "text-blue-600" : "text-slate-400"}`}
                    />
                    <span>User Management</span>
                  </span>
                  <MaterialIcon
                    name={userSubmenuOpen ? "expand_less" : "expand_more"}
                    className={`text-[18px] ${isInUserManagement ? "text-blue-600" : "text-slate-400"}`}
                  />
                </button>

                {userSubmenuOpen ? (
                  <ul className="mt-1 space-y-1 pl-9">
                    {visibleUserSubmenu.map((sub) => {
                      const active = isRouteActive(sub.href);
                      const pending = isNavPending(sub.href);
                      return (
                        <li key={sub.href}>
                          <Link
                            href={sub.href}
                            prefetch
                            aria-current={active ? "page" : undefined}
                            aria-busy={pending || undefined}
                            onMouseEnter={() => prefetchNav(sub.href)}
                            onFocus={() => prefetchNav(sub.href)}
                            onClick={(event) => navigateTo(sub.href, event)}
                            className={`flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-sm transition ${
                              active || pending
                                ? "bg-blue-50 font-semibold text-blue-700"
                                : "font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                            }`}
                          >
                            <span>{sub.label}</span>
                            {pending ? <CmsNavSpinner /> : null}
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                ) : null}
              </li>
            ) : null}

            {visibleCmsContentSubmenu.length > 0 ? (
              <li>
                <button
                  type="button"
                  onClick={() => setCmsContentExpanded((prev) => !prev)}
                  aria-expanded={cmsContentSubmenuOpen}
                  className={`flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition ${
                    isInCmsContent
                      ? "bg-blue-50 font-semibold text-blue-700"
                      : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                  }`}
                >
                  <span className="flex items-center gap-3">
                    <MaterialIcon
                      name="article"
                      className={`text-[20px] ${isInCmsContent ? "text-blue-600" : "text-slate-400"}`}
                    />
                    <span>CMS Content</span>
                  </span>
                  <MaterialIcon
                    name={cmsContentSubmenuOpen ? "expand_less" : "expand_more"}
                    className={`text-[18px] ${isInCmsContent ? "text-blue-600" : "text-slate-400"}`}
                  />
                </button>

                {cmsContentSubmenuOpen ? (
                  <ul className="mt-1 space-y-1 pl-9">
                    {visibleCmsContentSubmenu.map((sub) => {
                      const active = isRouteActive(sub.href);
                      const pending = isNavPending(sub.href);
                      return (
                        <li key={sub.href}>
                          <Link
                            href={sub.href}
                            prefetch
                            aria-current={active ? "page" : undefined}
                            aria-busy={pending || undefined}
                            onMouseEnter={() => prefetchNav(sub.href)}
                            onFocus={() => prefetchNav(sub.href)}
                            onClick={(event) => navigateTo(sub.href, event)}
                            className={`flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-sm transition ${
                              active || pending
                                ? "bg-blue-50 font-semibold text-blue-700"
                                : "font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                            }`}
                          >
                            <span>{sub.label}</span>
                            {pending ? <CmsNavSpinner /> : null}
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                ) : null}
              </li>
            ) : null}

            {showServiceManager ? (
              <li>
                <button
                  type="button"
                  onClick={() => setServiceManagerExpanded((prev) => !prev)}
                  aria-expanded={serviceManagerSubmenuOpen}
                  className={`flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition ${
                    isInServiceManager
                      ? "bg-blue-50 font-semibold text-blue-700"
                      : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                  }`}
                >
                  <span className="flex items-center gap-3">
                    <MaterialIcon
                      name="category"
                      className={`text-[20px] ${isInServiceManager ? "text-blue-600" : "text-slate-400"}`}
                    />
                    <span>Service Manager</span>
                  </span>
                  <MaterialIcon
                    name={serviceManagerSubmenuOpen ? "expand_less" : "expand_more"}
                    className={`text-[18px] ${isInServiceManager ? "text-blue-600" : "text-slate-400"}`}
                  />
                </button>

                {serviceManagerSubmenuOpen ? (
                  <ul className="mt-1 space-y-1 pl-6">
                    {visibleToursManagerSubmenu.length > 0 ? (
                      <li>
                        <div
                          className={`flex w-full items-center justify-between gap-1 rounded-lg transition ${
                            isInToursManager
                              ? "bg-blue-50 font-semibold text-blue-700"
                              : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                          }`}
                        >
                          <Link
                            href="/cmsadmin/dashboard/content/tours-manager"
                            prefetch
                            aria-current={
                              isRouteActive("/cmsadmin/dashboard/content/tours-manager")
                                ? "page"
                                : undefined
                            }
                            aria-busy={
                              isNavPending("/cmsadmin/dashboard/content/tours-manager") ||
                              undefined
                            }
                            onMouseEnter={() =>
                              prefetchNav("/cmsadmin/dashboard/content/tours-manager")
                            }
                            onFocus={() =>
                              prefetchNav("/cmsadmin/dashboard/content/tours-manager")
                            }
                            onClick={(event) => {
                              setToursManagerExpanded(true);
                              navigateTo(
                                "/cmsadmin/dashboard/content/tours-manager",
                                event,
                              );
                            }}
                            className="flex min-w-0 flex-1 items-center gap-2.5 px-3 py-2 text-sm font-medium"
                          >
                            <MaterialIcon
                              name="explore"
                              className={`text-[18px] ${
                                isInToursManager ? "text-blue-600" : "text-slate-400"
                              }`}
                            />
                            <span className="truncate">Tours Manager</span>
                            {isNavPending("/cmsadmin/dashboard/content/tours-manager") ? (
                              <CmsNavSpinner />
                            ) : null}
                          </Link>
                          <button
                            type="button"
                            onClick={() => setToursManagerExpanded((prev) => !prev)}
                            aria-expanded={toursManagerSubmenuOpen}
                            aria-label="Toggle Tours Manager submenu"
                            className="rounded-lg p-2 text-inherit hover:bg-blue-100/60"
                          >
                            <MaterialIcon
                              name={
                                toursManagerSubmenuOpen
                                  ? "expand_less"
                                  : "expand_more"
                              }
                              className={`text-[18px] ${
                                isInToursManager ? "text-blue-600" : "text-slate-400"
                              }`}
                            />
                          </button>
                        </div>

                        {toursManagerSubmenuOpen ? (
                          <ul className="mt-1 space-y-1 pl-6">
                            {visibleToursManagerSubmenu.map((sub) => {
                              const active = isRouteActive(sub.href);
                              const pending = isNavPending(sub.href);
                              return (
                                <li key={sub.href}>
                                  <Link
                                    href={sub.href}
                                    prefetch
                                    aria-current={active ? "page" : undefined}
                                    aria-busy={pending || undefined}
                                    onMouseEnter={() => prefetchNav(sub.href)}
                                    onFocus={() => prefetchNav(sub.href)}
                                    onClick={(event) => navigateTo(sub.href, event)}
                                    className={`flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-sm transition ${
                                      active || pending
                                        ? "bg-blue-50 font-semibold text-blue-700"
                                        : "font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                                    }`}
                                  >
                                    <span>{sub.label}</span>
                                    {pending ? <CmsNavSpinner /> : null}
                                  </Link>
                                </li>
                              );
                            })}
                          </ul>
                        ) : null}
                      </li>
                    ) : null}
                  </ul>
                ) : null}
              </li>
            ) : null}

            {visibleGlobalItemsSubmenu.length > 0 ? (
              <li>
                <button
                  type="button"
                  onClick={() => setGlobalItemsExpanded((prev) => !prev)}
                  aria-expanded={globalItemsSubmenuOpen}
                  className={`flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition ${
                    isInGlobalItems
                      ? "bg-blue-50 font-semibold text-blue-700"
                      : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                  }`}
                >
                  <span className="flex items-center gap-3">
                    <MaterialIcon
                      name="public"
                      className={`text-[20px] ${isInGlobalItems ? "text-blue-600" : "text-slate-400"}`}
                    />
                    <span>Global Items</span>
                  </span>
                  <MaterialIcon
                    name={globalItemsSubmenuOpen ? "expand_less" : "expand_more"}
                    className={`text-[18px] ${isInGlobalItems ? "text-blue-600" : "text-slate-400"}`}
                  />
                </button>

                {globalItemsSubmenuOpen ? (
                  <ul className="mt-1 space-y-1 pl-9">
                    {visibleGlobalItemsSubmenu.map((sub) => {
                      const active = isRouteActive(sub.href);
                      const pending = isNavPending(sub.href);
                      return (
                        <li key={sub.href}>
                          <Link
                            href={sub.href}
                            prefetch
                            aria-current={active ? "page" : undefined}
                            aria-busy={pending || undefined}
                            onMouseEnter={() => prefetchNav(sub.href)}
                            onFocus={() => prefetchNav(sub.href)}
                            onClick={(event) => navigateTo(sub.href, event)}
                            className={`flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-sm transition ${
                              active || pending
                                ? "bg-blue-50 font-semibold text-blue-700"
                                : "font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                            }`}
                          >
                            <span>{sub.label}</span>
                            {pending ? <CmsNavSpinner /> : null}
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                ) : null}
              </li>
            ) : null}

            {showPriceBookingEngine ? (
              <li>
                <button
                  type="button"
                  onClick={() => setPriceBookingExpanded((prev) => !prev)}
                  aria-expanded={priceBookingSubmenuOpen}
                  className={`flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-left text-sm font-medium transition ${
                    isInPriceBookingEngine
                      ? "bg-blue-50 font-semibold text-blue-700"
                      : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                  }`}
                >
                  <span className="flex items-center gap-3 text-left">
                    <MaterialIcon
                      name="sell"
                      className={`text-[20px] ${
                        isInPriceBookingEngine ? "text-blue-600" : "text-slate-400"
                      }`}
                    />
                    <span>Pricing &amp; Booking</span>
                  </span>
                  <MaterialIcon
                    name={priceBookingSubmenuOpen ? "expand_less" : "expand_more"}
                    className={`text-[18px] ${
                      isInPriceBookingEngine ? "text-blue-600" : "text-slate-400"
                    }`}
                  />
                </button>

                {priceBookingSubmenuOpen ? (
                  <ul className="mt-1 space-y-1 pl-9">
                    {visiblePriceBookingUpcoming.map((item) => {
                      if (item.href) {
                        const active = isRouteActive(item.href);
                        const pending = isNavPending(item.href);
                        return (
                          <li key={item.label}>
                            <Link
                              href={item.href}
                              prefetch
                              aria-current={active ? "page" : undefined}
                              aria-busy={pending || undefined}
                              onMouseEnter={() => prefetchNav(item.href!)}
                              onFocus={() => prefetchNav(item.href!)}
                              onClick={(event) => navigateTo(item.href!, event)}
                              className={`flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-sm transition ${
                                active || pending
                                  ? "bg-blue-50 font-semibold text-blue-700"
                                  : "font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                              }`}
                            >
                              <span>{item.label}</span>
                              {pending ? <CmsNavSpinner /> : null}
                            </Link>
                          </li>
                        );
                      }
                      return (
                        <li key={item.label}>
                          <div className="flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-sm text-slate-400">
                            <span className="truncate">{item.label}</span>
                            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                              Soon
                            </span>
                          </div>
                        </li>
                      );
                    })}

                    {visibleBookingEngineSettings.map((sub) => {
                      const active = isRouteActive(sub.href);
                      const pending = isNavPending(sub.href);
                      return (
                        <li key={sub.href}>
                          <Link
                            href={sub.href}
                            prefetch
                            aria-current={active ? "page" : undefined}
                            aria-busy={pending || undefined}
                            onMouseEnter={() => prefetchNav(sub.href)}
                            onFocus={() => prefetchNav(sub.href)}
                            onClick={(event) => navigateTo(sub.href, event)}
                            className={`flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-sm transition ${
                              active || pending
                                ? "bg-blue-50 font-semibold text-blue-700"
                                : "font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                            }`}
                          >
                            <span>{sub.label}</span>
                            {pending ? <CmsNavSpinner /> : null}
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                ) : null}
              </li>
            ) : null}

            {visibleSettingsSubmenu.length > 0 ? (
              <li>
                <button
                  type="button"
                  onClick={() => setSettingsExpanded((prev) => !prev)}
                  aria-expanded={settingsSubmenuOpen}
                  className={`flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition ${
                    isInSettings
                      ? "bg-blue-50 font-semibold text-blue-700"
                      : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                  }`}
                >
                  <span className="flex items-center gap-3">
                    <MaterialIcon
                      name="settings"
                      className={`text-[20px] ${isInSettings ? "text-blue-600" : "text-slate-400"}`}
                    />
                    <span>Settings</span>
                  </span>
                  <MaterialIcon
                    name={settingsSubmenuOpen ? "expand_less" : "expand_more"}
                    className={`text-[18px] ${isInSettings ? "text-blue-600" : "text-slate-400"}`}
                  />
                </button>

                {settingsSubmenuOpen ? (
                  <ul className="mt-1 space-y-1 pl-9">
                    <li className="px-3 py-1 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                      Media & Storage
                    </li>
                    {visibleSettingsSubmenu.map((sub) => {
                      const active = isRouteActive(sub.href);
                      const pending = isNavPending(sub.href);
                      return (
                        <li key={sub.href}>
                          <Link
                            href={sub.href}
                            prefetch
                            aria-current={active ? "page" : undefined}
                            aria-busy={pending || undefined}
                            onMouseEnter={() => prefetchNav(sub.href)}
                            onFocus={() => prefetchNav(sub.href)}
                            onClick={(event) => navigateTo(sub.href, event)}
                            className={`flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-sm transition ${
                              active || pending
                                ? "bg-blue-50 font-semibold text-blue-700"
                                : "font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                            }`}
                          >
                            <span>{sub.label}</span>
                            {pending ? <CmsNavSpinner /> : null}
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                ) : null}
              </li>
            ) : null}
          </ul>
        </div>

        {visibleUpcomingItems.length > 0 ? (
          <div>
            <p className="mb-2 px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Upcoming Modules
            </p>
            <ul className="space-y-1">
              {visibleUpcomingItems.map((item) => (
                <li key={item.label}>
                  <div
                    aria-disabled="true"
                    className="flex cursor-not-allowed items-center justify-between gap-2 rounded-lg px-3 py-2.5 text-sm font-medium text-slate-400"
                  >
                    <span className="flex items-center gap-3">
                      <MaterialIcon name={item.icon} className="text-[20px] text-slate-300" />
                      <span>{item.label}</span>
                    </span>
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                      Soon
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </nav>

      <div className="border-t border-slate-200 p-4">
        <Link
          href="/"
          className="flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
        >
          <MaterialIcon name="open_in_new" className="text-[16px]" />
          <span>View Public Storefront</span>
        </Link>
      </div>
    </div>
  );

  return (
    <div
      className="ngk-typography-scope flex min-h-screen w-full bg-slate-50 text-slate-900"
      style={typographyStyle}
    >
      {/* Desktop Sidebar */}
      <aside className="hidden w-72 shrink-0 border-r border-slate-200 bg-white lg:block">
        <div className="sticky top-0 h-screen">{sidebarNav}</div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen ? (
        <div className="fixed inset-0 z-50 flex lg:hidden" role="dialog" aria-modal="true">
          <div
            className="fixed inset-0 bg-slate-900/50 backdrop-blur-[1px]"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 flex w-72 max-w-[85vw] flex-col bg-white shadow-xl">
            {sidebarNav}
          </aside>
        </div>
      ) : null}

      {/* Main Content Area */}
      <div className="relative flex min-w-0 flex-1 flex-col">
        {isPageLoading ? (
          <div className="cms-nav-progress" role="progressbar" aria-label="Loading page" aria-busy="true">
            <div className="cms-nav-progress__bar" />
          </div>
        ) : null}

        <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center justify-between gap-4 border-b border-slate-200 bg-white px-3 sm:px-4 lg:px-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 text-slate-600 transition hover:bg-slate-50 lg:hidden"
            >
              <MaterialIcon name="menu" className="text-[22px]" />
            </button>
            <span className="text-sm font-semibold text-slate-900 sm:text-base">
              {getHeaderTitle(pathname)}
            </span>
          </div>

          <div className="flex items-center gap-3 sm:gap-4">
            <div className="flex items-center gap-2.5">
              <div
                aria-hidden="true"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#161950] text-xs font-semibold text-white"
              >
                {initials}
              </div>
              <div className="hidden text-right sm:block">
                <p className="text-sm font-semibold leading-tight text-slate-900">{displayName}</p>
                <p className="text-xs text-slate-500">{staff.email}</p>
              </div>
            </div>

            <form action={signOutCmsAction}>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 focus:outline-none focus:ring-2 focus:ring-slate-300"
              >
                <MaterialIcon name="logout" className="text-[16px]" />
                <span>Sign Out</span>
              </button>
            </form>
          </div>
        </header>

        <main className="w-full min-w-0 flex-1 px-3 py-4 sm:px-4 lg:px-4">
          {children}
        </main>
      </div>
    </div>
  );
}
