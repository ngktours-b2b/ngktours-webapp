"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { signOutStorefrontAction } from "@/app/(public)/login/actions";
import { productLinks } from "@/data/mock/nav";
import { BrandLogo } from "@/components/branding/BrandLogo";
import { MaterialIcon } from "@/components/ui/MaterialIcon";
import { useCart } from "@/components/cart/CartProvider";
import { useStorefrontAuth } from "@/lib/auth/storefront-auth-context";
import { useOptionalStorefrontPreferences } from "@/lib/auth/storefront-preferences-context";
import {
  getStorefrontDashboardLabel,
  getStorefrontDashboardPath,
} from "@/lib/auth/storefront-paths";
import { DEFAULT_BRANDING } from "@/lib/brand";
import { resolveStorefrontLocale } from "@/lib/i18n/locale-path";
import type { BrandingSettings } from "@/types/branding";
import { DEFAULT_FALLBACK_LANGUAGE_CODE } from "@/types/locales";
import { useSiteChrome } from "./site-chrome-context";

type SiteHeaderProps = {
  branding?: Pick<
    BrandingSettings,
    | "brandName"
    | "logoHeaderPath"
    | "logoHeaderOverlayPath"
    | "logoHeaderSize"
    | "logoHeaderFreeHeightPx"
    | "logoHeaderOverlaySize"
    | "logoHeaderOverlayFreeHeightPx"
    | "updatedAt"
  >;
  onFindBooking?: () => void;
  /** Opens the mobile auth popup instead of navigating to /login. */
  onMobileSignIn?: () => void;
  /** Desktop sign-in destination (includes optional ?next= return path). */
  signInHref?: string;
};

const SCROLL_SCROLLED_PX = 24;

function subscribeScroll(onStoreChange: () => void) {
  window.addEventListener("scroll", onStoreChange, { passive: true });
  return () => window.removeEventListener("scroll", onStoreChange);
}

function getScrolledSnapshot() {
  return window.scrollY > SCROLL_SCROLLED_PX;
}

function getScrolledServerSnapshot() {
  return false;
}

/** True after the first client paint so header chrome transitions never run on reload sync. */
function useChromeReady() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const id = requestAnimationFrame(() => setReady(true));
    return () => cancelAnimationFrame(id);
  }, []);
  return ready;
}

function useClickOutside(open: boolean, onClose: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("mousedown", handler);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", handler);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);
  return ref;
}

export function SiteHeader({
  branding = DEFAULT_BRANDING,
  onFindBooking,
  onMobileSignIn,
  signInHref,
}: SiteHeaderProps) {
  const pathname = usePathname();
  const chrome = useSiteChrome();
  const prefs = useOptionalStorefrontPreferences();
  const { count: cartCount } = useCart();
  const { user } = useStorefrontAuth();
  const signedIn = Boolean(user);
  const brandName = branding.brandName;
  const accountLabel = user?.fullName.trim() || user?.email || "Account";
  const dashboardHref = user ? getStorefrontDashboardPath(user.accountType) : "/dashboard";
  const dashboardLabel = user ? getStorefrontDashboardLabel(user.accountType) : "Dashboard";
  const resolvedFindBooking = onFindBooking ?? chrome?.openFindBooking;
  const resolvedMobileSignIn = onMobileSignIn ?? chrome?.openMobileSignIn;
  const resolvedSignInHref = signInHref ?? chrome?.signInHref ?? "/login";

  const languages = prefs?.languages ?? [];
  const currencyOptions = prefs?.canViewPrices ? prefs.selectableCurrencies : [];
  const localePending = Boolean(prefs?.isLocalePending);
  const currencyPending = Boolean(prefs?.isCurrencyPending);
  const pathResolved = resolveStorefrontLocale({
    pathname,
    defaultLocale: prefs?.defaultLanguageCode ?? DEFAULT_FALLBACK_LANGUAGE_CODE,
    enabledLocales: languages.map((l) => l.code),
  });
  // URL is source of truth; during an in-flight language switch prefer optimistic prefs.locale.
  const activeLocale = localePending
    ? (prefs?.locale ?? pathResolved.locale)
    : pathResolved.locale;
  const activeCurrencyCode = prefs?.currencyCode ?? "USD";
  const activeLanguage =
    languages.find((l) => l.code === activeLocale) ??
    languages.find((l) => l.isDefault) ??
    languages[0] ??
    null;
  const activeCurrency =
    currencyOptions.find((c) => c.code === activeCurrencyCode) ??
    currencyOptions[0] ??
    null;
  const showCurrencySwitcher = Boolean(prefs?.canViewPrices && currencyOptions.length > 0);
  const showLanguageSwitcher = languages.length > 1;

  const pathWithoutLocale = pathResolved.pathnameWithoutLocale;

  /** Overlay only on photo-hero pages so funnel content sits below the header. */
  const overlay =
    pathWithoutLocale === "/" ||
    pathWithoutLocale === "/tours" ||
    pathWithoutLocale === "/transfers";
  const scrolled = useSyncExternalStore(
    subscribeScroll,
    getScrolledSnapshot,
    getScrolledServerSnapshot,
  );
  const chromeReady = useChromeReady();
  const [mobile, setMobile] = useState(false);
  const [servicesOpen, setServicesOpen] = useState(false);
  const [currencyOpen, setCurrencyOpen] = useState(false);
  const [langOpen, setLangOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [mobileSection, setMobileSection] = useState("");
  const menuId = useId();
  const menuBtnRef = useRef<HTMLButtonElement>(null);
  const drawerRef = useRef<HTMLDivElement>(null);

  const servicesRef = useClickOutside(servicesOpen, () => setServicesOpen(false));
  const currencyRef = useClickOutside(currencyOpen, () => setCurrencyOpen(false));
  const langRef = useClickOutside(langOpen, () => setLangOpen(false));
  const accountRef = useClickOutside(accountOpen, () => setAccountOpen(false));

  const closeMobile = () => {
    setMobile(false);
    setMobileSection("");
  };

  useEffect(() => {
    if (!mobile) return;
    const prev = document.body.style.overflow;
    const menuBtn = menuBtnRef.current;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeMobile();
    };
    document.addEventListener("keydown", onKey);
    const firstFocusable = drawerRef.current?.querySelector<HTMLElement>(
      "button, a[href], [tabindex]:not([tabindex='-1'])",
    );
    firstFocusable?.focus();
    return () => {
      document.body.style.overflow = prev;
      document.removeEventListener("keydown", onKey);
      menuBtn?.focus();
    };
  }, [mobile]);

  const headerClass = [
    "site-header",
    overlay ? "is-overlay" : "",
    scrolled ? "is-scrolled" : "",
    mobile ? "is-open" : "",
    chromeReady ? "is-ready" : "",
  ]
    .filter(Boolean)
    .join(" ");

  /** Transparent hero header uses the overlay logo; solid/scrolled/open uses the BG logo. */
  const useOverlayLogo = overlay && !scrolled && !mobile;
  const headerLogoSrc = useOverlayLogo
    ? branding.logoHeaderOverlayPath
    : branding.logoHeaderPath;
  const headerLogoSize = useOverlayLogo
    ? branding.logoHeaderOverlaySize
    : branding.logoHeaderSize;
  const headerLogoFreeHeightPx = useOverlayLogo
    ? branding.logoHeaderOverlayFreeHeightPx
    : branding.logoHeaderFreeHeightPx;

  const signedInMenu = (
    <>
      <Link
        href="/myaccount"
        className="hd-menu-item"
        role="menuitem"
        onClick={() => {
          setAccountOpen(false);
          closeMobile();
        }}
      >
        <MaterialIcon name="manage_accounts" className="!text-[20px]" />
        <span className="hd-menu-text">My Account</span>
      </Link>
      <Link
        href={dashboardHref}
        className="hd-menu-item"
        role="menuitem"
        onClick={() => {
          setAccountOpen(false);
          closeMobile();
        }}
      >
        <MaterialIcon name="dashboard" className="!text-[20px]" />
        <span className="hd-menu-text">{dashboardLabel}</span>
      </Link>
      <form action={signOutStorefrontAction} className="contents">
        <button type="submit" className="hd-menu-item" role="menuitem">
          <MaterialIcon name="logout" className="!text-[20px]" />
          <span className="hd-menu-text">Sign out</span>
        </button>
      </form>
    </>
  );

  return (
    <header className={headerClass}>
      <div className="hd-inner">
        <div className="hd-side">
          <Link href="/" className="hd-logo" aria-label={brandName}>
            <BrandLogo
              branding={branding}
              src={headerLogoSrc}
              size={headerLogoSize}
              freeHeightPx={headerLogoFreeHeightPx}
              priority
              maxWidthPx={176}
            />
          </Link>
        </div>

        <nav className="hd-desktop hd-nav" aria-label="Menu">
          <div
            className={`hd-drop ${servicesOpen ? "is-open" : ""}`}
            ref={servicesRef}
            onMouseEnter={() => setServicesOpen(true)}
            onMouseLeave={() => setServicesOpen(false)}
          >
            <button
              type="button"
              className="hd-link"
              aria-expanded={servicesOpen}
              onClick={() => setServicesOpen((v) => !v)}
            >
              <span>Services</span>
              <MaterialIcon name="expand_more" className="hd-chevron hd-icon !text-[20px]" />
            </button>
            <div className="hd-menu" role="menu">
              <div className="hd-menu-label">Products</div>
              {productLinks.map((item) => (
                <Link key={item.href} href={item.href} className="hd-menu-item" role="menuitem">
                  <MaterialIcon name={item.icon} className="!text-[20px]" />
                  <span className="hd-menu-text">{item.label}</span>
                </Link>
              ))}
            </div>
          </div>

          <button type="button" className="hd-link" onClick={resolvedFindBooking}>
            <MaterialIcon name="search" className="hd-icon !text-[20px]" />
            <span>Find Booking</span>
          </button>
        </nav>

        <div className="hd-side">
          <div className="hd-desktop hd-group">
            {showCurrencySwitcher && activeCurrency ? (
              <div className={`hd-drop ${currencyOpen ? "is-open" : ""}`} ref={currencyRef}>
                <button
                  type="button"
                  className="hd-chip"
                  aria-expanded={currencyOpen}
                  aria-busy={currencyPending || undefined}
                  disabled={currencyPending}
                  onClick={() => {
                    setCurrencyOpen((v) => !v);
                    setLangOpen(false);
                  }}
                >
                  <span>{activeCurrency.code}</span>
                  <MaterialIcon name="expand_more" className="hd-chevron !text-[18px]" />
                </button>
                <div className="hd-menu is-end" role="menu">
                  {currencyOptions.map((c) => (
                    <button
                      key={c.code}
                      type="button"
                      className="hd-menu-item"
                      role="menuitem"
                      disabled={currencyPending}
                      onClick={() => {
                        prefs?.setCurrencyCode(c.code);
                        setCurrencyOpen(false);
                      }}
                    >
                      <span className="hd-menu-text">
                        {c.code} — {c.name}
                      </span>
                      {activeCurrency.code === c.code ? (
                        <MaterialIcon name="check" className="!text-[18px] text-[var(--color-primary)]" />
                      ) : null}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}

            {showLanguageSwitcher && activeLanguage ? (
              <div className={`hd-drop ${langOpen ? "is-open" : ""}`} ref={langRef}>
                <button
                  type="button"
                  className="hd-chip"
                  aria-expanded={langOpen}
                  aria-busy={localePending || undefined}
                  disabled={localePending}
                  onClick={() => {
                    setLangOpen((v) => !v);
                    setCurrencyOpen(false);
                  }}
                >
                  <span>{activeLanguage.code.toUpperCase()}</span>
                  <MaterialIcon name="expand_more" className="hd-chevron !text-[18px]" />
                </button>
                <div className="hd-menu is-end" role="menu">
                  {languages.map((l) => (
                    <button
                      key={l.code}
                      type="button"
                      className="hd-menu-item"
                      role="menuitem"
                      disabled={localePending}
                      onClick={() => {
                        prefs?.setLocale(l.code);
                        setLangOpen(false);
                      }}
                    >
                      <span className="hd-menu-text">{l.nativeName || l.name}</span>
                      {activeLanguage.code === l.code ? (
                        <MaterialIcon name="check" className="!text-[18px] text-[var(--color-primary)]" />
                      ) : null}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
          </div>

          {signedIn ? (
            <div className={`hd-drop hd-desktop ${accountOpen ? "is-open" : ""}`} ref={accountRef}>
              <button
                type="button"
                className="btn hd-account-btn"
                aria-expanded={accountOpen}
                aria-haspopup="menu"
                onClick={() => {
                  setAccountOpen((v) => !v);
                  setCurrencyOpen(false);
                  setLangOpen(false);
                }}
              >
                <MaterialIcon name="person" className="hd-icon !text-[18px]" />
                <span>Account</span>
                <MaterialIcon name="expand_more" className="hd-chevron !text-[18px]" />
              </button>
              <div className="hd-menu is-end" role="menu">
                <div className="hd-menu-label">{accountLabel}</div>
                {signedInMenu}
              </div>
            </div>
          ) : (
            <Link href={resolvedSignInHref} className="btn hd-account-btn hd-desktop">
              <MaterialIcon name="login" className="hd-icon !text-[18px]" />
              <span>Sign in</span>
            </Link>
          )}

          <Link href="/cart" className="hd-icon-btn hd-cart" aria-label={cartCount > 0 ? `Cart (${cartCount})` : "Cart"}>
            <MaterialIcon name="shopping_cart" className="!text-[22px]" />
            {cartCount > 0 ? <span className="hd-cart-badge">{cartCount}</span> : null}
          </Link>

          <button
            ref={menuBtnRef}
            type="button"
            className="hd-icon-btn hd-mobile-only"
            aria-label={mobile ? "Close menu" : "Open menu"}
            aria-expanded={mobile}
            aria-controls={menuId}
            onClick={() => setMobile((v) => !v)}
          >
            <MaterialIcon name={mobile ? "close" : "menu"} className="!text-[22px]" />
          </button>
        </div>
      </div>

      <button
        type="button"
        className={`hd-backdrop hd-mobile-only ${mobile ? "is-open" : ""}`}
        aria-label="Close menu"
        tabIndex={mobile ? 0 : -1}
        onClick={closeMobile}
      />

      <div
        id={menuId}
        ref={drawerRef}
        className={`hd-mobile hd-mobile-only ${mobile ? "is-open" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-label="Mobile navigation"
        aria-hidden={!mobile}
      >
        <nav className="hd-mobile-nav" aria-label="Mobile menu">
          <button
            type="button"
            className="hd-menu-item"
            aria-expanded={mobileSection === "services"}
            onClick={() => setMobileSection((s) => (s === "services" ? "" : "services"))}
          >
            <MaterialIcon name="grid_view" className="!text-[20px]" />
            <span className="hd-menu-text">Services</span>
            <MaterialIcon
              name="expand_more"
              className={`hd-chevron !text-[20px] ${mobileSection === "services" ? "rotate-180" : ""}`}
            />
          </button>
          {mobileSection === "services" && (
            <div className="hd-mobile-sub">
              {productLinks.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  className="hd-menu-item"
                  onClick={closeMobile}
                >
                  <MaterialIcon name={item.icon} className="!text-[20px]" />
                  <span className="hd-menu-text">{item.label}</span>
                </Link>
              ))}
            </div>
          )}

          <button
            type="button"
            className="hd-menu-item"
            onClick={() => {
              closeMobile();
              resolvedFindBooking?.();
            }}
          >
            <MaterialIcon name="search" className="!text-[20px]" />
            <span className="hd-menu-text">Find Booking</span>
          </button>

          <div className="hd-mobile-divider" />

          {showCurrencySwitcher && activeCurrency ? (
            <>
              <button
                type="button"
                className="hd-menu-item"
                aria-expanded={mobileSection === "currency"}
                aria-busy={currencyPending || undefined}
                disabled={currencyPending}
                onClick={() => setMobileSection((s) => (s === "currency" ? "" : "currency"))}
              >
                <MaterialIcon name="payments" className="!text-[20px]" />
                <span className="hd-menu-text">Currency · {activeCurrency.code}</span>
                <MaterialIcon
                  name="expand_more"
                  className={`hd-chevron !text-[20px] ${mobileSection === "currency" ? "rotate-180" : ""}`}
                />
              </button>
              {mobileSection === "currency" ? (
                <div className="hd-mobile-sub">
                  {currencyOptions.map((c) => (
                    <button
                      key={c.code}
                      type="button"
                      className="hd-menu-item"
                      disabled={currencyPending}
                      onClick={() => {
                        prefs?.setCurrencyCode(c.code);
                        setMobileSection("");
                      }}
                    >
                      <span className="hd-menu-text">
                        {c.code} — {c.name}
                      </span>
                      {activeCurrency.code === c.code ? (
                        <MaterialIcon name="check" className="!text-[18px] text-[var(--color-primary)]" />
                      ) : null}
                    </button>
                  ))}
                </div>
              ) : null}
            </>
          ) : null}

          {showLanguageSwitcher && activeLanguage ? (
            <>
              <button
                type="button"
                className="hd-menu-item"
                aria-expanded={mobileSection === "language"}
                aria-busy={localePending || undefined}
                disabled={localePending}
                onClick={() => setMobileSection((s) => (s === "language" ? "" : "language"))}
              >
                <MaterialIcon name="language" className="!text-[20px]" />
                <span className="hd-menu-text">
                  Language · {activeLanguage.nativeName || activeLanguage.name}
                </span>
                <MaterialIcon
                  name="expand_more"
                  className={`hd-chevron !text-[20px] ${mobileSection === "language" ? "rotate-180" : ""}`}
                />
              </button>
              {mobileSection === "language" ? (
                <div className="hd-mobile-sub">
                  {languages.map((l) => (
                    <button
                      key={l.code}
                      type="button"
                      className="hd-menu-item"
                      disabled={localePending}
                      onClick={() => {
                        prefs?.setLocale(l.code);
                        setMobileSection("");
                      }}
                    >
                      <span className="hd-menu-text">{l.nativeName || l.name}</span>
                      {activeLanguage.code === l.code ? (
                        <MaterialIcon name="check" className="!text-[18px] text-[var(--color-primary)]" />
                      ) : null}
                    </button>
                  ))}
                </div>
              ) : null}
            </>
          ) : null}

          {signedIn ? (
            <>
              <div className="hd-mobile-divider" />
              {signedInMenu}
            </>
          ) : null}
        </nav>

        <div className="hd-mobile-actions">
          {signedIn ? (
            <Link href="/myaccount" className="btn w-full" onClick={closeMobile}>
              My Account
            </Link>
          ) : (
            <button
              type="button"
              className="btn w-full"
              onClick={() => {
                closeMobile();
                resolvedMobileSignIn?.();
              }}
            >
              Sign in
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
