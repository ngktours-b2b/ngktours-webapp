"use client";

import Image from "next/image";
import { useEffect, useState, useSyncExternalStore } from "react";

function subscribeNoop() {
  return () => {};
}

export function HeroBackground() {
  const ready = useSyncExternalStore(subscribeNoop, () => true, () => false);
  const [parallax, setParallax] = useState(0);

  useEffect(() => {
    const onScroll = () => setParallax(Math.min(window.scrollY * 0.25, 120));
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <div className={`hr-bg ${ready ? "is-ready" : ""}`} aria-hidden>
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
