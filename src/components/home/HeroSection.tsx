"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { SearchTabId } from "@/data/mock/nav";
import { MaterialIcon } from "@/components/ui/MaterialIcon";
import { HeroBackground } from "./HeroBackground";
import { TourSearchPanel } from "./search/TourSearchPanel";
import { FlightSearchPanel } from "./search/FlightSearchPanel";
import { StaySearchPanel } from "./search/StaySearchPanel";
import { CarSearchPanel } from "./search/CarSearchPanel";
import { CruiseSearchPanel } from "./search/CruiseSearchPanel";
import { BusSearchPanel, FerrySearchPanel, RailSearchPanel } from "./search/RouteSearchPanel";
import { getDefaultSearchFilterConfig } from "@/lib/cms/search-filters/default-config";
import {
  getStorefrontSearchTabs,
  getVisibleServiceFields,
  resolveStorefrontDefaultTab,
} from "@/lib/cms/search-filters/storefront";
import type { SearchFilterConfig, SearchFilterServiceKey } from "@/types/search-filters";

function PackagesSearchPanel({
  searchFilterConfig,
}: {
  searchFilterConfig: SearchFilterConfig;
}) {
  return (
    <TourSearchPanel
      kind="package"
      heroFields={getVisibleServiceFields(searchFilterConfig, "packages", "hero")}
    />
  );
}

type PanelProps = {
  searchFilterConfig: SearchFilterConfig;
  cmsDestinations?: string[];
  cmsCategories?: Array<{ value: string; label: string }>;
};

const panels: Record<
  SearchTabId,
  React.ComponentType<PanelProps>
> = {
  flights: () => <FlightSearchPanel />,
  stays: () => <StaySearchPanel />,
  tours: ({ searchFilterConfig, cmsDestinations, cmsCategories }) => (
    <TourSearchPanel
      heroFields={getVisibleServiceFields(searchFilterConfig, "tours", "hero")}
      cmsDestinations={cmsDestinations}
      cmsCategories={cmsCategories}
    />
  ),
  packages: PackagesSearchPanel,
  cars: () => <CarSearchPanel />,
  cruises: () => <CruiseSearchPanel />,
  bus: () => <BusSearchPanel />,
  ferries: () => <FerrySearchPanel />,
  rail: () => <RailSearchPanel />,
};

type Indicator = { x: number; w: number };

type HeroSectionProps = {
  title?: string;
  subtitle?: string;
  searchFilterConfig?: SearchFilterConfig;
  cmsDestinations?: string[];
  cmsCategories?: Array<{ value: string; label: string }>;
};

export function HeroSection({
  title = "Find your next adventure",
  subtitle = "Book flights, stays, tours, and more — all in one place with trusted travel partners.",
  searchFilterConfig,
  cmsDestinations,
  cmsCategories,
}: HeroSectionProps) {
  const config = searchFilterConfig ?? getDefaultSearchFilterConfig();
  const tabs = useMemo(() => getStorefrontSearchTabs(config), [config]);
  const defaultTab = useMemo(
    () => resolveStorefrontDefaultTab(config),
    [config],
  );

  const [activeTab, setActiveTab] = useState<SearchFilterServiceKey>(defaultTab);
  const [loaded, setLoaded] = useState<Partial<Record<SearchTabId, boolean>>>({
    [defaultTab]: true,
  });
  const [indicator, setIndicator] = useState<Indicator>({ x: 0, w: 0 });
  const [tabsReady, setTabsReady] = useState(false);
  const [indMotion, setIndMotion] = useState(false);
  const tabsRef = useRef<HTMLDivElement>(null);
  const btnRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  // If CMS disables the selected tab, fall back without an effect sync.
  const resolvedActiveTab = tabs.some((tab) => tab.id === activeTab)
    ? activeTab
    : defaultTab;
  const loadedWithFallback =
    loaded[resolvedActiveTab] || resolvedActiveTab === defaultTab
      ? { ...loaded, [resolvedActiveTab]: true }
      : loaded;

  const loadSearch = useCallback((id: SearchTabId) => {
    setLoaded((prev) => (prev[id] ? prev : { ...prev, [id]: true }));
  }, []);

  const measureTab = useCallback((tabId: SearchTabId): Indicator | null => {
    const btn = btnRefs.current[tabId];
    const box = tabsRef.current;
    if (!btn || !box) return null;
    const boxRect = box.getBoundingClientRect();
    const btnRect = btn.getBoundingClientRect();
    if (btnRect.width < 1) return null;
    return { x: btnRect.left - boxRect.left + box.scrollLeft, w: btnRect.width };
  }, []);

  useEffect(() => {
    let frame = 0;
    frame = requestAnimationFrame(() => {
      const next = measureTab(defaultTab);
      if (!next) return;
      setIndicator(next);
      setTabsReady(true);
    });
    return () => cancelAnimationFrame(frame);
  }, [measureTab, defaultTab]);

  useEffect(() => {
    if (!tabsReady) return;
    const onResize = () => {
      const next = measureTab(resolvedActiveTab);
      if (next) setIndicator(next);
    };
    window.addEventListener("resize", onResize);
    const box = tabsRef.current;
    box?.addEventListener("scroll", onResize, { passive: true });
    return () => {
      window.removeEventListener("resize", onResize);
      box?.removeEventListener("scroll", onResize);
    };
  }, [tabsReady, resolvedActiveTab, measureTab]);

  const selectTab = (id: SearchFilterServiceKey) => {
    if (id !== resolvedActiveTab) {
      setIndMotion(true);
      btnRefs.current[id]?.scrollIntoView({
        behavior: "smooth",
        inline: "center",
        block: "nearest",
      });
      const next = measureTab(id);
      if (next) setIndicator(next);
    }
    setActiveTab(id);
    loadSearch(id);
  };

  const ActivePanel = panels[resolvedActiveTab];
  const tabIndex = tabs.findIndex((t) => t.id === resolvedActiveTab);

  return (
    <section className="hr">
      <HeroBackground />
      <div className="hr-wrap is-ready">
        <div className="hr-head">
          <h1 className="hr-title">{title}</h1>
          {subtitle ? <p className="hr-sub">{subtitle}</p> : null}
          <div className="hr-badges">
            <span className="hr-badge">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                <path d="M12 3l7 3v5c0 5-3.5 8.5-7 10-3.5-1.5-7-5-7-10V6l7-3z" />
              </svg>
              Secure booking
            </span>
            <span className="hr-badge">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                <circle cx="12" cy="12" r="9" />
                <path d="M12 7v5l3 2" />
              </svg>
              24/7 support
            </span>
            <span className="hr-badge">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                <path d="M4 12h16M12 4v16" />
              </svg>
              Best price deals
            </span>
          </div>
        </div>

        <div className="hr-tabs-row">
          <div className="hr-tabs-box">
            <div
              className={`hr-tabs is-compact is-measured${indMotion ? " is-ind-motion" : ""}`}
              role="tablist"
              ref={tabsRef}
            >
              <span
                className={`hr-tab-ind ${!tabsReady || tabIndex < 0 ? "is-off" : ""} ${
                  tabIndex <= 0 ? "no-start" : ""
                } ${tabIndex >= tabs.length - 1 ? "no-end" : ""}`}
                style={{ ["--x" as string]: `${indicator.x}px`, ["--w" as string]: `${indicator.w}px` }}
                aria-hidden
              >
                <i className="c-start" />
                <i className="c-end" />
              </span>
              {tabs.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  className={`hr-tab ${resolvedActiveTab === tab.id ? "is-active" : ""}`}
                  aria-selected={resolvedActiveTab === tab.id}
                  ref={(el) => {
                    btnRefs.current[tab.id] = el;
                  }}
                  onClick={() => selectTab(tab.id)}
                  onMouseEnter={() => loadSearch(tab.id)}
                  onFocus={() => loadSearch(tab.id)}
                >
                  <span className="hr-tab-in">
                    <MaterialIcon
                      name={tab.icon}
                      className="hr-tab-icon"
                      filled={resolvedActiveTab === tab.id}
                    />
                    <span className="hr-tab-label">{tab.label}</span>
                  </span>
                </button>
              ))}
            </div>
          </div>

          {config.hero.showAiTripPlanner ? (
            <button type="button" className="hr-ai" onClick={() => selectTab(defaultTab)}>
              <span className="hr-ai-icon">
                <MaterialIcon name="auto_awesome" />
              </span>
              <span>AI Trip Planner</span>
              <span className="hr-ai-arrow">
                <MaterialIcon name="arrow_forward" className="!text-[18px]" />
              </span>
              <span className="hr-ai-shine" aria-hidden />
            </button>
          ) : null}
        </div>

        <div
          className={`hr-card${tabIndex <= 0 ? " is-flush-start" : ""}${indMotion ? " is-tab-switched" : ""}`}
        >
          {tabs.map((tab) => {
            const Panel = panels[tab.id];
            const isActive = resolvedActiveTab === tab.id;
            if (!loadedWithFallback[tab.id] && !isActive) return null;
            return (
              <div key={tab.id} className={`hr-panel ${isActive ? "is-active" : ""}`} role="tabpanel" hidden={!isActive}>
                {isActive || loadedWithFallback[tab.id] ? (
                  <Panel
                    searchFilterConfig={config}
                    cmsDestinations={cmsDestinations}
                    cmsCategories={cmsCategories}
                  />
                ) : null}
              </div>
            );
          })}
          {!ActivePanel && (
            <div className="hr-card-skel">
              <div className="hr-skel-top">
                <i className="is-pill" />
                <i className="is-pill is-short" />
              </div>
              <div className="hr-skel-grid">
                <i />
                <i />
                <i />
                <i />
                <i className="is-btn" />
              </div>
            </div>
          )}
        </div>

        <div className="hr-shortcuts-row">
          <div className="hr-shortcuts">
            <Link href="/tours" className="hr-shortcut">
              <svg className="hr-ico hr-ico-bag" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
                <path className="i-handle" d="M9 7V6a3 3 0 0 1 6 0v1" />
                <rect className="i-body" x="4" y="7" width="16" height="13" rx="2" />
              </svg>
              <span>Tours</span>
            </Link>
            <Link href="/visa" className="hr-shortcut">
              <svg className="hr-ico hr-ico-globe" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
                <circle className="i-ring" cx="12" cy="12" r="9" />
                <path className="i-meridian" d="M12 3v18M3 12h18" />
                <path className="i-axis" d="M5 8h14M5 16h14" />
              </svg>
              <span>Visa</span>
            </Link>
            <Link href="/esim" className="hr-shortcut">
              <svg className="hr-ico hr-ico-esim" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
                <g className="i-corners" fill="none" stroke="currentColor" strokeWidth="1.9">
                  <path d="M3.5 8V5.8a2.3 2.3 0 0 1 2.3-2.3H8" />
                  <path d="M16 3.5h2.2a2.3 2.3 0 0 1 2.3 2.3V8" />
                  <path d="M20.5 16v2.2a2.3 2.3 0 0 1-2.3 2.3H16" />
                  <path d="M8 20.5H5.8a2.3 2.3 0 0 1-2.3-2.3V16" />
                </g>
                <g className="i-chip">
                  <rect x="7" y="7" width="4.3" height="4.3" rx="1.1" />
                  <rect x="12.7" y="7" width="4.3" height="4.3" rx="1.1" />
                  <rect x="7" y="12.7" width="4.3" height="4.3" rx="1.1" />
                </g>
                <rect className="i-scan" x="4.5" y="11.2" width="15" height="1.6" rx="0.8" />
              </svg>
              <span>eSIM</span>
            </Link>
            <Link href="/help" className="hr-shortcut">
              <svg className="hr-ico hr-ico-shield" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
                <path className="i-shield" d="M12 3l7 3v5c0 5-3.5 8.5-7 10-3.5-1.5-7-5-7-10V6l7-3z" />
                <path className="i-tick" d="M9 12l2 2 4-4" />
              </svg>
              <span>Support</span>
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
