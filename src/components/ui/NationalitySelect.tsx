"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { MaterialIcon } from "@/components/ui/MaterialIcon";

const ALL_NATIONALITIES = [
  "United Arab Emirates",
  "Saudi Arabia",
  "Qatar",
  "Kuwait",
  "Oman",
  "Bahrain",
  "United States",
  "United Kingdom",
  "Canada",
  "Australia",
  "New Zealand",
  "India",
  "Pakistan",
  "Bangladesh",
  "Sri Lanka",
  "Philippines",
  "Indonesia",
  "Malaysia",
  "Singapore",
  "Thailand",
  "China",
  "Japan",
  "South Korea",
  "Egypt",
  "Jordan",
  "Lebanon",
  "Morocco",
  "Tunisia",
  "Turkey",
  "Germany",
  "France",
  "Italy",
  "Spain",
  "Netherlands",
  "Belgium",
  "Switzerland",
  "Austria",
  "Sweden",
  "Norway",
  "Denmark",
  "Ireland",
  "Portugal",
  "Poland",
  "Greece",
  "Russia",
  "South Africa",
  "Nigeria",
  "Kenya",
  "Brazil",
  "Mexico",
  "Argentina",
];

type Props = {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  placeholder?: string;
};

export function NationalitySelect({
  value,
  onChange,
  disabled = false,
  placeholder = "Select nationality",
}: Props) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [rect, setRect] = useState<{ top: number; left: number; width: number } | null>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return ALL_NATIONALITIES;
    return ALL_NATIONALITIES.filter((n) => n.toLowerCase().includes(q));
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const updatePos = () => {
      const r = btnRef.current?.getBoundingClientRect();
      if (r) setRect({ top: r.bottom + 4, left: r.left, width: Math.max(r.width, 220) });
    };
    updatePos();
    window.setTimeout(() => inputRef.current?.focus(), 0);

    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (btnRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("scroll", updatePos, true);
    window.addEventListener("resize", updatePos);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("scroll", updatePos, true);
      window.removeEventListener("resize", updatePos);
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div className="relative">
      <button
        ref={btnRef}
        type="button"
        disabled={disabled}
        onClick={() => {
          if (disabled) return;
          setOpen((v) => !v);
          setQuery("");
        }}
        className="select flex w-full items-center justify-between gap-2 text-left"
        style={{ backgroundImage: "none", paddingRight: "0.65rem" }}
        aria-expanded={open}
        aria-haspopup="listbox"
      >
        <span className="truncate">{value || placeholder}</span>
        <MaterialIcon name="expand_more" className="!text-[18px] shrink-0 text-slate-400" />
      </button>

      {open && rect && typeof document !== "undefined"
        ? createPortal(
            <div
              ref={menuRef}
              style={{ position: "fixed", top: rect.top, left: rect.left, width: rect.width, zIndex: 1100 }}
              className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl"
              role="listbox"
            >
              <div className="border-b border-slate-100 p-2">
                <div className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5">
                  <MaterialIcon name="search" className="!text-[16px] text-slate-400" />
                  <input
                    ref={inputRef}
                    type="text"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Search nationality..."
                    className="w-full bg-transparent text-xs text-slate-900 outline-none"
                  />
                </div>
              </div>
              <div className="max-h-52 overflow-y-auto py-1">
                {filtered.length > 0 ? (
                  filtered.map((nat) => {
                    const active = nat === value;
                    return (
                      <button
                        key={nat}
                        type="button"
                        role="option"
                        aria-selected={active}
                        onClick={() => {
                          onChange(nat);
                          setOpen(false);
                          setQuery("");
                        }}
                        className={`flex w-full items-center justify-between px-3 py-2 text-left text-xs transition-colors ${
                          active ? "bg-blue-50 font-semibold text-blue-700" : "text-slate-700 hover:bg-slate-50"
                        }`}
                      >
                        <span className="truncate">{nat}</span>
                        {active ? <MaterialIcon name="check" className="!text-[15px] text-blue-600" /> : null}
                      </button>
                    );
                  })
                ) : (
                  <div className="px-3 py-2 text-xs text-slate-400">No matches found</div>
                )}
              </div>
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
