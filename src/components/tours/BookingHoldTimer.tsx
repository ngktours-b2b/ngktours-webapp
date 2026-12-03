"use client";

import { useEffect, useState } from "react";

const HOLD_MS = 15 * 60 * 1000;

export function BookingHoldTimer({ expiresAt }: { expiresAt: number }) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const remaining = Math.max(0, expiresAt - now);
  const expired = remaining <= 0;
  const mins = Math.floor(remaining / 60000);
  const secs = Math.floor((remaining % 60000) / 1000);
  const pct = expired ? 0 : Math.min(100, (remaining / HOLD_MS) * 100);
  const stage = expired ? "expired" : remaining < 3 * 60 * 1000 ? "danger" : remaining < 7 * 60 * 1000 ? "warn" : "";

  return (
    <div className="tb-aside-card tb-timer-card" role="status">
      <div className="tb-timer-top">
        <span className="tb-timer-label">
          <span className={`tb-timer-dot ${stage}`} aria-hidden />
          Time remaining
        </span>
        <span className="tb-timer-clock">
          {expired ? "00:00" : `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`}
        </span>
      </div>
      <div className={`tb-timer-bar ${stage}`}>
        <span style={{ width: `${pct}%` }} />
      </div>
      <p className="tb-timer-note">
        {expired
          ? "Hold expired — you can still complete this mock booking."
          : "We are holding your fare while you complete traveler details."}
      </p>
    </div>
  );
}
