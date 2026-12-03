import Link from "next/link";

/** Dump `.ma` Mobile Apps promo — phones mock + store buttons + 3 points */
export function MobileApps() {
  return (
    <div className="container" style={{ marginTop: 20, marginBottom: 28 }}>
      <section className="ma">
        <span className="ma-glow" aria-hidden />
        <div className="ma-grid">
          <div>
            <p className="ma-eyebrow">Mobile Apps</p>
            <h2 className="ma-title">
              Your whole trip, <em>in your pocket.</em>
            </h2>
            <p className="ma-lead">
              Search, book and manage flights, stays, tours, visas and eSIMs from one screen, with
              every ticket and voucher at hand.
            </p>
            <div className="ma-stores">
              <Link
                className="ma-store"
                href="#app-store"
              >
                <svg viewBox="0 0 384 512" fill="currentColor" aria-hidden>
                  <path d="M318.7 268.7c-.2-36.7 16.4-64.4 50-84.8-18.8-26.9-47.2-41.7-84.7-44.6-35.5-2.8-74.3 20.7-88.5 20.7-15 0-49.4-19.7-76.4-19.7C63.3 141.2 4 184.8 4 273.5q0 39.3 14.4 81.2c12.8 36.7 59 126.7 107.2 125.2 25.2-.6 43-17.9 75.8-17.9 31.8 0 48.3 17.9 76.4 17.9 48.6-.7 90.4-82.5 102.6-119.3-65.2-30.7-61.7-90-61.7-91.9zm-56.6-164.2c27.3-32.4 24.8-61.9 24-72.5-24.1 1.4-52 16.4-67.9 34.9-17.5 19.8-27.8 44.3-25.6 71.9 26.1 2 49.9-11.4 69.5-34.3z" />
                </svg>
                <span>
                  <small>Download on the</small>
                  <b>App Store</b>
                </span>
              </Link>
              <Link
                className="ma-store"
                href="#google-play"
              >
                <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden>
                  <path d="M3.609 1.814 13.792 12 3.61 22.186a.996.996 0 0 1-.61-.92V2.734a1 1 0 0 1 .609-.92zm10.89 10.893 2.302 2.302-10.937 6.333 8.635-8.635zm3.199-3.198 2.807 1.626a1 1 0 0 1 0 1.73l-2.808 1.626L15.206 12l2.492-2.491zM5.864 2.658 16.8 8.99l-2.302 2.302-8.635-8.635z" />
                </svg>
                <span>
                  <small>Get it on</small>
                  <b>Google Play</b>
                </span>
              </Link>
            </div>
          </div>

          <div className="ma-phones" aria-hidden>
            <div className="ma-phone is-back">
              <div className="ma-screen">
                <div className="ma-bar">
                  <span>9:41</span>
                  <span>●●●</span>
                </div>
                <div className="ma-ticket">
                  <small>Flights · Confirmed</small>
                  <div className="ma-route">
                    DXB<span />
                    LHR
                  </div>
                  <div className="ma-cells">
                    <div>
                      <small>Date</small>
                      <b>12 Oct</b>
                    </div>
                    <div>
                      <small>Time</small>
                      <b>07:30</b>
                    </div>
                    <div>
                      <small>Seat</small>
                      <b>14A</b>
                    </div>
                  </div>
                  <div className="ma-qr">
                    {Array.from({ length: 49 }).map((_, i) => (
                      <i key={i} />
                    ))}
                  </div>
                </div>
                <div className="ma-note">
                  <b>Stays · Confirmed</b>London · 12–15 Oct · 2 Adults
                </div>
                <div className="ma-note">
                  <b>eSIM · Active</b>United Kingdom · 5 GB · 15 Days
                </div>
              </div>
            </div>

            <div className="ma-phone is-front">
              <div className="ma-screen">
                <div className="ma-bar">
                  <span>9:41</span>
                  <span>●●●</span>
                </div>
                <div className="ma-hello">
                  <small>Welcome</small>
                  <b>Where to next?</b>
                </div>
                <div className="ma-search">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
                    <circle cx="11" cy="11" r="7" />
                    <path d="m20 20-3.5-3.5" />
                  </svg>
                  <span>Search…</span>
                </div>
                <div className="ma-tiles">
                  <div className="ma-tile">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M21 16v-2l-8-5V3.5A1.5 1.5 0 0 0 11.5 2 1.5 1.5 0 0 0 10 3.5V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5l8 2.5z" />
                    </svg>
                    <span>Flights</span>
                  </div>
                  <div className="ma-tile">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M3 21V7l9-4 9 4v14M9 21v-6h6v6M8 11h.01M12 11h.01M16 11h.01" />
                    </svg>
                    <span>Stays</span>
                  </div>
                  <div className="ma-tile">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M5 17h14M6 17l1.5-6h9L18 17M6 17v2M18 17v2M8 14h.01M16 14h.01" />
                    </svg>
                    <span>Cars</span>
                  </div>
                  <div className="ma-tile">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                      <circle cx="12" cy="12" r="9" />
                      <path d="m15 9-2 6-4 2 2-6z" />
                    </svg>
                    <span>Tours</span>
                  </div>
                  <div className="ma-tile">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                      <rect x="4" y="3" width="16" height="18" rx="2" />
                      <circle cx="12" cy="10" r="2.5" />
                      <path d="M8 17c1-2 7-2 8 0" />
                    </svg>
                    <span>Visa</span>
                  </div>
                  <div className="ma-tile">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M7 3h7l5 5v13H7z" />
                      <rect x="9.5" y="11.5" width="6" height="5" rx="1" />
                    </svg>
                    <span>eSIM</span>
                  </div>
                </div>
                <div className="ma-deal">
                  <i />
                  <div>
                    <b>DXB → LHR</b>
                    <small>Emirates · 7h 35m</small>
                  </div>
                  <em>$669</em>
                </div>
                <div className="ma-deal">
                  <i />
                  <div>
                    <b>Makkah · 7 Days</b>
                    <small>Umrah · 4★</small>
                  </div>
                  <em>$1,200</em>
                </div>
              </div>
            </div>
          </div>

          <ol className="ma-points">
            <li className="ma-point">
              <b>01</b>
              <div>
                <h3>Book in a few taps</h3>
                <p>
                  Flights, stays, tours, visas and eSIMs in one app, with one account and your saved
                  travellers.
                </p>
              </div>
            </li>
            <li className="ma-point">
              <b>02</b>
              <div>
                <h3>Every ticket at hand</h3>
                <p>Tickets, vouchers and invoices of all your bookings, ready to show at the counter.</p>
              </div>
            </li>
            <li className="ma-point">
              <b>03</b>
              <div>
                <h3>Updates as they happen</h3>
                <p>Confirmations, changes and reminders reach you the moment they happen.</p>
              </div>
            </li>
          </ol>
        </div>
      </section>
    </div>
  );
}
