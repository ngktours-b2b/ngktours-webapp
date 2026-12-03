"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { currencies, languages, productLinks } from "@/data/mock/nav";
import { MaterialIcon } from "@/components/ui/MaterialIcon";
import { useCart } from "@/components/cart/CartProvider";
import { BRAND_LOGO, BRAND_NAME } from "@/lib/brand";

function subscribeAuth(onStoreChange: () => void) {
  if (typeof window === "undefined") return () => {};
  const handler = () => onStoreChange();
  window.addEventListener("storage", handler);
  window.addEventListener("ngk-auth-change", handler);
  return () => {
    window.removeEventListener("storage", handler);
    window.removeEventListener("ngk-auth-change", handler);
  };
}

function getSignedInSnapshot() {
  try {
    return window.localStorage.getItem("ngk_signed_in") === "1";
  } catch {
    return false;
  }
}

function getSignedInServerSnapshot() {
  return false;
}

type SiteHeaderProps = {
  onFindBooking?: () => void;
};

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

export function SiteHeader({ onFindBooking }: SiteHeaderProps) {
  const pathname = usePathname();
  const { count: cartCount } = useCart();
  /** Overlay only on photo-hero pages so funnel content sits below the header. */
  const overlay = pathname === "/" || pathname === "/tours" || pathname === "/transfers";
  const [scrolled, setScrolled] = useState(false);
  const [mobile, setMobile] = useState(false);
  const [servicesOpen, setServicesOpen] = useState(false);
  const [currencyOpen, setCurrencyOpen] = useState(false);
  const [langOpen, setLangOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  /** Placeholder auth flag until real session wiring exists. */
  const signedIn = useSyncExternalStore(subscribeAuth, getSignedInSnapshot, getSignedInServerSnapshot);
  const [currency, setCurrency] = useState<(typeof currencies)[number]>(currencies[0]);
  const [language, setLanguage] = useState<(typeof languages)[number]>(languages[0]);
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

  const markSignedIn = () => {
    try {
      window.localStorage.setItem("ngk_signed_in", "1");
      window.dispatchEvent(new Event("ngk-auth-change"));
    } catch {
      /* ignore */
    }
  };

  const markSignedOut = () => {
    setAccountOpen(false);
    try {
      window.localStorage.removeItem("ngk_signed_in");
      window.dispatchEvent(new Event("ngk-auth-change"));
    } catch {
      /* ignore */
    }
  };

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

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
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <header className={headerClass}>
      <div className="hd-inner">
        <div className="hd-side">
          <Link href="/" className="hd-logo" aria-label={BRAND_NAME}>
            <Image
              src={BRAND_LOGO}
              alt={BRAND_NAME}
              width={160}
              height={40}
              priority
              unoptimized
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

          <button type="button" className="hd-link" onClick={onFindBooking}>
            <MaterialIcon name="search" className="hd-icon !text-[20px]" />
            <span>Find Booking</span>
          </button>
        </nav>

        <div className="hd-side">
          <div className="hd-desktop hd-group">
            <div className={`hd-drop ${currencyOpen ? "is-open" : ""}`} ref={currencyRef}>
              <button
                type="button"
                className="hd-chip"
                aria-expanded={currencyOpen}
                onClick={() => {
                  setCurrencyOpen((v) => !v);
                  setLangOpen(false);
                }}
              >
                <span>{currency.code}</span>
                <MaterialIcon name="expand_more" className="hd-chevron !text-[18px]" />
              </button>
              <div className="hd-menu is-end" role="menu">
                {currencies.map((c) => (
                  <button
                    key={c.code}
                    type="button"
                    className="hd-menu-item"
                    role="menuitem"
                    onClick={() => {
                      setCurrency(c);
                      setCurrencyOpen(false);
                    }}
                  >
                    <span className="hd-menu-text">
                      {c.code} — {c.label}
                    </span>
                    {currency.code === c.code && (
                      <MaterialIcon name="check" className="!text-[18px] text-[var(--color-primary)]" />
                    )}
                  </button>
                ))}
              </div>
            </div>

            <div className={`hd-drop ${langOpen ? "is-open" : ""}`} ref={langRef}>
              <button
                type="button"
                className="hd-chip"
                aria-expanded={langOpen}
                onClick={() => {
                  setLangOpen((v) => !v);
                  setCurrencyOpen(false);
                }}
              >
                <span>{language.code.toUpperCase()}</span>
                <MaterialIcon name="expand_more" className="hd-chevron !text-[18px]" />
              </button>
              <div className="hd-menu is-end" role="menu">
                {languages.map((l) => (
                  <button
                    key={l.code}
                    type="button"
                    className="hd-menu-item"
                    role="menuitem"
                    onClick={() => {
                      setLanguage(l);
                      setLangOpen(false);
                    }}
                  >
                    <span className="hd-menu-text">{l.label}</span>
                    {language.code === l.code && (
                      <MaterialIcon name="check" className="!text-[18px] text-[var(--color-primary)]" />
                    )}
                  </button>
                ))}
              </div>
            </div>
          </div>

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
              <MaterialIcon name={signedIn ? "person" : "login"} className="hd-icon !text-[18px]" />
              <span>{signedIn ? "Account" : "Sign in"}</span>
              <MaterialIcon name="expand_more" className="hd-chevron !text-[18px]" />
            </button>
            <div className="hd-menu is-end" role="menu">
              {signedIn ? (
                <>
                  <Link
                    href="/dashboard"
                    className="hd-menu-item"
                    role="menuitem"
                    onClick={() => setAccountOpen(false)}
                  >
                    <MaterialIcon name="dashboard" className="!text-[20px]" />
                    <span className="hd-menu-text">Dashboard</span>
                  </Link>
                  <Link
                    href="/profile"
                    className="hd-menu-item"
                    role="menuitem"
                    onClick={() => setAccountOpen(false)}
                  >
                    <MaterialIcon name="manage_accounts" className="!text-[20px]" />
                    <span className="hd-menu-text">Profile</span>
                  </Link>
                  <Link
                    href="/bookings"
                    className="hd-menu-item"
                    role="menuitem"
                    onClick={() => setAccountOpen(false)}
                  >
                    <MaterialIcon name="confirmation_number" className="!text-[20px]" />
                    <span className="hd-menu-text">My Bookings</span>
                  </Link>
                  <button
                    type="button"
                    className="hd-menu-item"
                    role="menuitem"
                    onClick={markSignedOut}
                  >
                    <MaterialIcon name="logout" className="!text-[20px]" />
                    <span className="hd-menu-text">Sign out</span>
                  </button>
                </>
              ) : (
                <>
                  <Link
                    href="/login"
                    className="hd-menu-item"
                    role="menuitem"
                    onClick={() => {
                      markSignedIn();
                      setAccountOpen(false);
                    }}
                  >
                    <MaterialIcon name="login" className="!text-[20px]" />
                    <span className="hd-menu-text">Login</span>
                  </Link>
                  <Link
                    href="/register"
                    className="hd-menu-item"
                    role="menuitem"
                    onClick={() => {
                      markSignedIn();
                      setAccountOpen(false);
                    }}
                  >
                    <MaterialIcon name="person_add" className="!text-[20px]" />
                    <span className="hd-menu-text">Register</span>
                  </Link>
                </>
              )}
            </div>
          </div>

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
              onFindBooking?.();
            }}
          >
            <MaterialIcon name="search" className="!text-[20px]" />
            <span className="hd-menu-text">Find Booking</span>
          </button>

          <div className="hd-mobile-divider" />

          <button
            type="button"
            className="hd-menu-item"
            aria-expanded={mobileSection === "currency"}
            onClick={() => setMobileSection((s) => (s === "currency" ? "" : "currency"))}
          >
            <MaterialIcon name="payments" className="!text-[20px]" />
            <span className="hd-menu-text">Currency · {currency.code}</span>
            <MaterialIcon
              name="expand_more"
              className={`hd-chevron !text-[20px] ${mobileSection === "currency" ? "rotate-180" : ""}`}
            />
          </button>
          {mobileSection === "currency" && (
            <div className="hd-mobile-sub">
              {currencies.map((c) => (
                <button
                  key={c.code}
                  type="button"
                  className="hd-menu-item"
                  onClick={() => {
                    setCurrency(c);
                    setMobileSection("");
                  }}
                >
                  <span className="hd-menu-text">
                    {c.code} — {c.label}
                  </span>
                  {currency.code === c.code && (
                    <MaterialIcon name="check" className="!text-[18px] text-[var(--color-primary)]" />
                  )}
                </button>
              ))}
            </div>
          )}

          <button
            type="button"
            className="hd-menu-item"
            aria-expanded={mobileSection === "language"}
            onClick={() => setMobileSection((s) => (s === "language" ? "" : "language"))}
          >
            <MaterialIcon name="language" className="!text-[20px]" />
            <span className="hd-menu-text">Language · {language.label}</span>
            <MaterialIcon
              name="expand_more"
              className={`hd-chevron !text-[20px] ${mobileSection === "language" ? "rotate-180" : ""}`}
            />
          </button>
          {mobileSection === "language" && (
            <div className="hd-mobile-sub">
              {languages.map((l) => (
                <button
                  key={l.code}
                  type="button"
                  className="hd-menu-item"
                  onClick={() => {
                    setLanguage(l);
                    setMobileSection("");
                  }}
                >
                  <span className="hd-menu-text">{l.label}</span>
                  {language.code === l.code && (
                    <MaterialIcon name="check" className="!text-[18px] text-[var(--color-primary)]" />
                  )}
                </button>
              ))}
            </div>
          )}

          <div className="hd-mobile-divider" />

          {signedIn ? (
            <>
              <Link href="/dashboard" className="hd-menu-item" onClick={closeMobile}>
                <MaterialIcon name="dashboard" className="!text-[20px]" />
                <span className="hd-menu-text">Dashboard</span>
              </Link>
              <Link href="/profile" className="hd-menu-item" onClick={closeMobile}>
                <MaterialIcon name="manage_accounts" className="!text-[20px]" />
                <span className="hd-menu-text">Profile</span>
              </Link>
              <Link href="/bookings" className="hd-menu-item" onClick={closeMobile}>
                <MaterialIcon name="confirmation_number" className="!text-[20px]" />
                <span className="hd-menu-text">My Bookings</span>
              </Link>
              <button
                type="button"
                className="hd-menu-item"
                onClick={() => {
                  markSignedOut();
                  closeMobile();
                }}
              >
                <MaterialIcon name="logout" className="!text-[20px]" />
                <span className="hd-menu-text">Sign out</span>
              </button>
            </>
          ) : (
            <>
              <Link
                href="/login"
                className="hd-menu-item"
                onClick={() => {
                  markSignedIn();
                  closeMobile();
                }}
              >
                <MaterialIcon name="login" className="!text-[20px]" />
                <span className="hd-menu-text">Login</span>
              </Link>
              <Link
                href="/register"
                className="hd-menu-item"
                onClick={() => {
                  markSignedIn();
                  closeMobile();
                }}
              >
                <MaterialIcon name="person_add" className="!text-[20px]" />
                <span className="hd-menu-text">Register</span>
              </Link>
            </>
          )}
        </nav>

        <div className="hd-mobile-actions">
          {signedIn ? (
            <Link href="/dashboard" className="btn w-full" onClick={closeMobile}>
              Dashboard
            </Link>
          ) : (
            <Link
              href="/login"
              className="btn w-full"
              onClick={() => {
                markSignedIn();
                closeMobile();
              }}
            >
              Sign in
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
