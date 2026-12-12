"use client";

import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { createPortal } from "react-dom";
import { CountryFlag } from "@/components/ui/CountryFlag";
import { MaterialIcon } from "@/components/ui/MaterialIcon";
import { useGlobalCountries } from "@/lib/global-items/countries/global-countries-context";
import {
  filterGlobalCountries,
  getCountryByCode,
  resolveCountryCode,
} from "@/lib/global-items/countries/helpers";
import type { PublicGlobalCountry } from "@/types/global-items";

export type CountrySelectValueField = "codeAlpha2" | "name";
export type CountrySelectVariant = "storefront" | "cms";

export type CountrySelectProps = {
  value: string;
  onChange: (value: string, country: PublicGlobalCountry | null) => void;
  /** Optional explicit list override. Defaults to GlobalCountriesProvider context. */
  countries?: PublicGlobalCountry[];
  /** Value emitted on selection. Defaults to canonical ISO alpha-2 ("codeAlpha2"). */
  valueField?: CountrySelectValueField;
  variant?: CountrySelectVariant;
  disabled?: boolean;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyText?: string;
  allowClear?: boolean;
  clearLabel?: string;
  showCode?: boolean;
  id?: string;
  name?: string;
  ariaLabel?: string;
  triggerClassName?: string;
};

type MenuRect = {
  top: number;
  left: number;
  width: number;
  openAbove: boolean;
};

const MENU_ESTIMATED_HEIGHT = 272;

export function CountrySelect({
  value,
  onChange,
  countries: countriesProp,
  valueField = "codeAlpha2",
  variant = "storefront",
  disabled = false,
  placeholder = "Select country",
  searchPlaceholder = "Search country or code...",
  emptyText = "No matching countries",
  allowClear = false,
  clearLabel = "Clear selection",
  showCode = true,
  id,
  name,
  ariaLabel,
  triggerClassName,
}: CountrySelectProps) {
  const contextCountries = useGlobalCountries();
  const countries = countriesProp ?? contextCountries;

  const listboxId = useId();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const [rect, setRect] = useState<MenuRect | null>(null);

  const btnRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const selectedCountry = useMemo(() => {
    const code = resolveCountryCode(value, countries);
    return code ? getCountryByCode(countries, code) : null;
  }, [countries, value]);

  const trimmedRawValue = value.trim();
  const displayLabel = selectedCountry
    ? selectedCountry.name
    : trimmedRawValue || placeholder;
  const hasSelection = Boolean(selectedCountry || trimmedRawValue);

  const filtered = useMemo(
    () => filterGlobalCountries(countries, query),
    [countries, query],
  );

  const safeActiveIndex =
    filtered.length === 0 ? -1 : Math.min(Math.max(activeIndex, 0), filtered.length - 1);

  useEffect(() => {
    if (!open) return;

    const updatePos = () => {
      const r = btnRef.current?.getBoundingClientRect();
      if (!r) return;
      const spaceBelow = window.innerHeight - r.bottom;
      const openAbove = spaceBelow < MENU_ESTIMATED_HEIGHT && r.top > spaceBelow;
      const width = Math.max(r.width, 240);
      const maxLeft = Math.max(8, window.innerWidth - width - 8);
      const left = Math.min(Math.max(8, r.left), maxLeft);
      const top = openAbove ? Math.max(8, r.top - 4) : r.bottom + 4;
      setRect({ top, left, width, openAbove });
    };

    updatePos();
    const timer = window.setTimeout(() => inputRef.current?.focus(), 0);

    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (btnRef.current?.contains(target) || menuRef.current?.contains(target)) {
        return;
      }
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        btnRef.current?.focus();
      }
    };

    window.addEventListener("scroll", updatePos, true);
    window.addEventListener("resize", updatePos);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("scroll", updatePos, true);
      window.removeEventListener("resize", updatePos);
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  useEffect(() => {
    if (!open || safeActiveIndex < 0) return;
    const optionEl = listRef.current?.querySelector<HTMLElement>(
      `[data-option-index="${safeActiveIndex}"]`,
    );
    optionEl?.scrollIntoView({ block: "nearest" });
  }, [open, safeActiveIndex]);

  function handleSelect(country: PublicGlobalCountry) {
    const nextValue = valueField === "name" ? country.name : country.codeAlpha2;
    onChange(nextValue, country);
    setOpen(false);
    setQuery("");
    btnRef.current?.focus();
  }

  function handleClear() {
    onChange("", null);
    setOpen(false);
    setQuery("");
    btnRef.current?.focus();
  }

  function handleToggle() {
    if (disabled) return;
    setOpen((prev) => {
      const next = !prev;
      if (next) {
        setQuery("");
        const currentIdx = selectedCountry
          ? countries.findIndex((c) => c.codeAlpha2 === selectedCountry.codeAlpha2)
          : -1;
        setActiveIndex(currentIdx >= 0 ? currentIdx : 0);
      }
      return next;
    });
  }

  function handleSearchKeyDown(e: ReactKeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (filtered.length > 0) {
        setActiveIndex((prev) => (prev + 1) % filtered.length);
      }
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (filtered.length > 0) {
        setActiveIndex((prev) => (prev - 1 + filtered.length) % filtered.length);
      }
    } else if (e.key === "Home") {
      e.preventDefault();
      if (filtered.length > 0) setActiveIndex(0);
    } else if (e.key === "End") {
      e.preventDefault();
      if (filtered.length > 0) setActiveIndex(filtered.length - 1);
    } else if (e.key === "Enter") {
      e.preventDefault();
      const target = filtered[safeActiveIndex];
      if (target) handleSelect(target);
    }
  }

  const defaultTriggerClass =
    variant === "cms"
      ? "flex h-10 w-full items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 text-start text-sm text-slate-900 shadow-xs transition hover:border-slate-300 focus:border-[#006ce4] focus:outline-none focus:ring-2 focus:ring-[#006ce4]/15 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-400"
      : "select flex w-full items-center justify-between gap-2 text-start";

  const resolvedTriggerClass = triggerClassName ?? defaultTriggerClass;

  return (
    <div className="relative">
      {name ? <input type="hidden" name={name} value={value} /> : null}
      <button
        ref={btnRef}
        id={id}
        type="button"
        disabled={disabled}
        onClick={handleToggle}
        className={resolvedTriggerClass}
        style={
          variant === "storefront" && !triggerClassName
            ? { backgroundImage: "none", paddingInlineEnd: "0.65rem" }
            : undefined
        }
        aria-label={ariaLabel}
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-controls={open ? listboxId : undefined}
      >
        <span className="flex min-w-0 items-center gap-2">
          {selectedCountry ? (
            <CountryFlag
              codeAlpha2={selectedCountry.codeAlpha2}
              flagAsset={selectedCountry.flagAsset}
              size="sm"
            />
          ) : null}
          <span
            className={`truncate ${
              hasSelection ? "text-slate-900" : "text-slate-400"
            }`}
          >
            {displayLabel}
          </span>
        </span>
        <MaterialIcon
          name={open ? "expand_less" : "expand_more"}
          className="!text-[18px] shrink-0 text-slate-400"
        />
      </button>

      {open && rect && typeof document !== "undefined"
        ? createPortal(
            <div
              ref={menuRef}
              id={listboxId}
              style={{
                position: "fixed",
                top: rect.top,
                left: rect.left,
                width: rect.width,
                transform: rect.openAbove ? "translateY(-100%)" : undefined,
                zIndex: 1100,
              }}
              className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl"
              role="listbox"
              aria-label={ariaLabel ?? placeholder}
            >
              <div className="border-b border-slate-100 p-2">
                <div className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5">
                  <MaterialIcon
                    name="search"
                    className="!text-[16px] shrink-0 text-slate-400"
                  />
                  <input
                    ref={inputRef}
                    type="text"
                    value={query}
                    onChange={(e) => {
                      setQuery(e.target.value);
                      setActiveIndex(0);
                    }}
                    onKeyDown={handleSearchKeyDown}
                    placeholder={searchPlaceholder}
                    aria-label={searchPlaceholder}
                    className="w-full bg-transparent text-xs text-slate-900 outline-none placeholder:text-slate-400"
                  />
                  {query ? (
                    <button
                      type="button"
                      onClick={() => {
                        setQuery("");
                        setActiveIndex(0);
                        inputRef.current?.focus();
                      }}
                      aria-label="Clear search"
                      className="text-slate-400 hover:text-slate-600"
                    >
                      <MaterialIcon name="close" className="!text-[14px]" />
                    </button>
                  ) : null}
                </div>
              </div>

              <div ref={listRef} className="max-h-56 overflow-y-auto py-1">
                {allowClear && hasSelection && !query ? (
                  <button
                    type="button"
                    onClick={handleClear}
                    className="flex w-full items-center gap-2 border-b border-slate-100 px-3 py-2 text-start text-xs font-medium text-slate-500 transition-colors hover:bg-slate-50 hover:text-slate-700"
                  >
                    <MaterialIcon name="close" className="!text-[14px]" />
                    <span>{clearLabel}</span>
                  </button>
                ) : null}

                {filtered.length > 0 ? (
                  filtered.map((country, idx) => {
                    const isSelected =
                      selectedCountry?.codeAlpha2 === country.codeAlpha2;
                    const isHighlighted = idx === safeActiveIndex;
                    return (
                      <button
                        key={country.codeAlpha2}
                        type="button"
                        role="option"
                        data-option-index={idx}
                        aria-selected={isSelected}
                        onMouseEnter={() => setActiveIndex(idx)}
                        onClick={() => handleSelect(country)}
                        className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-start text-xs transition-colors ${
                          isSelected
                            ? "bg-blue-50 font-semibold text-blue-700"
                            : isHighlighted
                              ? "bg-slate-100 text-slate-900"
                              : "text-slate-700 hover:bg-slate-50"
                        }`}
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          <CountryFlag
                            codeAlpha2={country.codeAlpha2}
                            flagAsset={country.flagAsset}
                            size="sm"
                          />
                          <span className="truncate">{country.name}</span>
                        </span>
                        <span className="flex shrink-0 items-center gap-1.5">
                          {showCode ? (
                            <span className="font-mono text-[10px] font-medium text-slate-400">
                              {country.codeAlpha2}
                            </span>
                          ) : null}
                          {isSelected ? (
                            <MaterialIcon
                              name="check"
                              className="!text-[15px] text-blue-600"
                            />
                          ) : null}
                        </span>
                      </button>
                    );
                  })
                ) : (
                  <div className="px-3 py-3 text-center text-xs text-slate-400">
                    {countries.length === 0
                      ? "No countries available"
                      : emptyText}
                  </div>
                )}
              </div>
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
