"use client";

import Image from "next/image";
import { useSyncExternalStore } from "react";

function subscribeScroll(onStoreChange: () => void) {
  window.addEventListener("scroll", onStoreChange, { passive: true });
  return () => window.removeEventListener("scroll", onStoreChange);
}

function getParallaxSnapshot() {
  return Math.min(window.scrollY * 0.25, 120);
}

function getParallaxServerSnapshot() {
  return 0;
}

export function HeroBackground() {
  const parallax = useSyncExternalStore(
    subscribeScroll,
    getParallaxSnapshot,
    getParallaxServerSnapshot,
  );

  return (
    <div className="hr-bg is-ready" aria-hidden>
      <div className="hr-bg-move" style={{ transform: `translate3d(0, ${parallax}px, 0)` }}>
        <Image
          src="/hero/hero-006-ff87da9011.png"
          alt=""
          fill
          priority
          className="hr-bg-layer object-cover"
          sizes="100vw"
        />
        <Image
          src="/hero/hero-006-ff87da9011.png"
          alt=""
          fill
          className="hr-bg-layer is-b object-cover"
          sizes="100vw"
        />
      </div>
      <div className="hr-shade" />
    </div>
  );
}
