import Image from "next/image";
import Link from "next/link";
import { footerMenus } from "@/data/mock/nav";
import { BRAND_LOGO_INVERTED, BRAND_NAME } from "@/lib/brand";

export function SiteFooter() {
  return (
    <footer className="ft">
      <div className="container">
        <div className="ft-top">
          <div className="ft-brand">
            <Link href="/" aria-label={BRAND_NAME}>
              <Image
                src={BRAND_LOGO_INVERTED}
                alt={BRAND_NAME}
                width={160}
                height={40}
                unoptimized
              />
            </Link>
            <p className="ft-tagline">
              Your trusted travel partner for unforgettable journeys. Discover the world with our
              comprehensive booking services.
            </p>
            <ul className="ft-contact">
              <li>
                <span>
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                    <path d="M12 21s7-6.2 7-11a7 7 0 1 0-14 0c0 4.8 7 11 7 11Z" />
                    <circle cx="12" cy="10" r="2.5" />
                  </svg>
                </span>
                <span>71 St, Suite 900 San Francisco, United States</span>
              </li>
              <li>
                <span>
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                    <path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2Z" />
                  </svg>
                </span>
                <a href="tel:+123456789">+123456789</a>
              </li>
              <li>
                <span>
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                    <rect x="3" y="5" width="18" height="14" rx="2" />
                    <path d="m3 7 9 6 9-6" />
                  </svg>
                </span>
                <a href="mailto:email@agency.com">email@agency.com</a>
              </li>
            </ul>
          </div>

          <div className="ft-menus" style={{ ["--ft-cols" as string]: 3 }}>
            {footerMenus.map((menu) => (
              <div key={menu.title}>
                <h3 className="ft-h">{menu.title}</h3>
                <ul className="ft-menu">
                  {menu.links.map((link) => (
                    <li key={link.href}>
                      <Link href={link.href}>{link.label}</Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>

          <div className="ft-side">
            <div className="ft-news">
              <h3 className="ft-h">Newsletter</h3>
              <p>Subscribe for deals and travel inspiration.</p>
              <form className="ft-news-row" action="#" method="post">
                <input type="email" name="email" placeholder="Your email" required />
                <button type="submit">Subscribe</button>
              </form>
            </div>
            <h3 className="ft-h">Follow us</h3>
            <div className="ft-social">
              {["facebook", "twitter", "instagram", "youtube"].map((name) => (
                <a key={name} href={`#${name}`} aria-label={name}>
                  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden>
                    <circle cx="12" cy="12" r="8" opacity="0.35" />
                  </svg>
                </a>
              ))}
            </div>
            <div className="ft-apps">
              <a href="#app-store" className="ft-app">
                <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden>
                  <path d="M16.5 3.5c-.8.1-1.8.6-2.4 1.2-.5.6-1 1.5-.8 2.4.9.1 1.8-.4 2.4-1 .6-.6 1-1.5.8-2.6zM19 17.2c-.5 1.1-.8 1.6-1.5 2.6-.9 1.3-2.2 2.9-3.8 2.9-1.1 0-1.8-.7-3-.7s-2 .7-3 .7c-1.6 0-2.9-1.5-3.8-2.8C2.3 17.5 1 13.4 2.6 10.6c.9-1.6 2.5-2.6 4.2-2.6 1.2 0 2.2.8 3 .8s2.1-.9 3.5-.8c1.3.1 2.4.7 3.1 1.7-2.7 1.5-2.3 5.4.6 6.5z" />
                </svg>
                <span>
                  <small>Download on the</small>
                  <b>App Store</b>
                </span>
              </a>
              <a href="#google-play" className="ft-app">
                <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden>
                  <path d="M3.6 2.3c-.4.2-.6.6-.6 1.1v17.2c0 .5.2.9.6 1.1l9.7-9.7L3.6 2.3zm11.2 6.4L6.1 3.1l9.8 5.6h-.1zM6.1 20.9l8.7-5.1-2.1-2.1-6.6 7.2zm12.5-7.2-2.7 1.6-2.4-2.4 2.4-2.4 2.7 1.6c.7.4.7 1.2 0 1.6z" />
                </svg>
                <span>
                  <small>Get it on</small>
                  <b>Google Play</b>
                </span>
              </a>
            </div>
          </div>
        </div>
      </div>

      <div className="ft-strip">
        <div className="container">
          <a href="#secure" className="ft-mark">
            <span>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                <path d="M12 3l7 3v5c0 5-3.5 8.5-7 10-3.5-1.5-7-5-7-10V6l7-3z" />
              </svg>
            </span>
            <span>Secure payments</span>
          </a>
          <a href="#support" className="ft-mark">
            <span>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                <path d="M12 22a8 8 0 1 0-8-8" />
                <path d="M12 8v4l2 2" />
              </svg>
            </span>
            <span>24/7 Support</span>
          </a>
          <div className="ft-pay">
            <small>We accept</small>
            <span className="ft-pay-logo" aria-label="Visa">
              <svg viewBox="0 0 48 32" aria-hidden>
                <rect width="48" height="32" rx="4" fill="#1a1f71" />
                <text x="8" y="21" fill="#fff" fontSize="12" fontWeight="700">
                  VISA
                </text>
              </svg>
            </span>
            <span className="ft-pay-logo" aria-label="Mastercard">
              <svg viewBox="0 0 48 32" aria-hidden>
                <rect width="48" height="32" rx="4" fill="#eee" />
                <circle cx="20" cy="16" r="8" fill="#eb001b" />
                <circle cx="28" cy="16" r="8" fill="#f79e1b" />
              </svg>
            </span>
          </div>
        </div>
      </div>

      <div className="ft-bottom">
        <div className="container">
          <p className="ft-copy">
            © 2026 <b>{BRAND_NAME}</b>. All rights reserved.
          </p>
          <ul className="ft-legal">
            <li>
              <Link href="/terms">Terms</Link>
            </li>
            <li>
              <Link href="/privacy">Privacy</Link>
            </li>
            <li>
              <Link href="/cookies">Cookies</Link>
            </li>
          </ul>
          <div />
        </div>
      </div>
    </footer>
  );
}
