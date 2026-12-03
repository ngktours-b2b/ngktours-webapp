"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { MaterialIcon } from "@/components/ui/MaterialIcon";

export type CountryDialOption = {
  iso: string;
  name: string;
  code: string;
};

export const COUNTRY_DIAL_CODES: CountryDialOption[] = [
  { iso: "AE", name: "United Arab Emirates", code: "+971" },
  { iso: "SA", name: "Saudi Arabia", code: "+966" },
  { iso: "QA", name: "Qatar", code: "+974" },
  { iso: "KW", name: "Kuwait", code: "+965" },
  { iso: "OM", name: "Oman", code: "+968" },
  { iso: "BH", name: "Bahrain", code: "+973" },
  { iso: "US", name: "United States", code: "+1" },
  { iso: "GB", name: "United Kingdom", code: "+44" },
  { iso: "CA", name: "Canada", code: "+1" },
  { iso: "AU", name: "Australia", code: "+61" },
  { iso: "IN", name: "India", code: "+91" },
  { iso: "PK", name: "Pakistan", code: "+92" },
  { iso: "BD", name: "Bangladesh", code: "+880" },
  { iso: "LK", name: "Sri Lanka", code: "+94" },
  { iso: "PH", name: "Philippines", code: "+63" },
  { iso: "MY", name: "Malaysia", code: "+60" },
  { iso: "SG", name: "Singapore", code: "+65" },
  { iso: "ID", name: "Indonesia", code: "+62" },
  { iso: "TH", name: "Thailand", code: "+66" },
  { iso: "CN", name: "China", code: "+86" },
  { iso: "JP", name: "Japan", code: "+81" },
  { iso: "KR", name: "South Korea", code: "+82" },
  { iso: "EG", name: "Egypt", code: "+20" },
  { iso: "JO", name: "Jordan", code: "+962" },
  { iso: "LB", name: "Lebanon", code: "+961" },
  { iso: "MA", name: "Morocco", code: "+212" },
  { iso: "TR", name: "Turkey", code: "+90" },
  { iso: "DE", name: "Germany", code: "+49" },
  { iso: "FR", name: "France", code: "+33" },
  { iso: "IT", name: "Italy", code: "+39" },
  { iso: "ES", name: "Spain", code: "+34" },
  { iso: "NL", name: "Netherlands", code: "+31" },
  { iso: "CH", name: "Switzerland", code: "+41" },
  { iso: "SE", name: "Sweden", code: "+46" },
  { iso: "NO", name: "Norway", code: "+47" },
  { iso: "IE", name: "Ireland", code: "+353" },
  { iso: "RU", name: "Russia", code: "+7" },
  { iso: "ZA", name: "South Africa", code: "+27" },
  { iso: "NG", name: "Nigeria", code: "+234" },
  { iso: "BR", name: "Brazil", code: "+55" },
  { iso: "MX", name: "Mexico", code: "+52" },
];

type Props = {
  value: string;
  onChange: (option: CountryDialOption) => void;
  compact?: boolean;
};

export function CountryCodeSelect({ value, onChange, compact = false }: Props) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [rect, setRect] = useState<{ top: number; left: number; width: number } | null>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const selected = useMemo(
    () => COUNTRY_DIAL_CODES.find((c) => c.code === value) ?? COUNTRY_DIAL_CODES[0],
    [value],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return COUNTRY_DIAL_CODES;
    return COUNTRY_DIAL_CODES.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.code.toLowerCase().includes(q) ||
        c.code.replace("+", "").includes(q) ||
        c.iso.toLowerCase().includes(q),
    );
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const updatePos = () => {
      const r = btnRef.current?.getBoundingClientRect();
      if (r) setRect({ top: r.bottom + 4, left: r.left, width: compact ? 256 : Math.max(r.width, 240) });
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
  }, [open, compact]);

  return (
    <div className="relative">
      <button
        ref={btnRef}
        type="button"
        onClick={() => {
          setOpen((v) => !v);
          setQuery("");
        }}
        className={
          compact
            ? "flex h-full items-center gap-1 rounded-l-[10px] border-r border-slate-200 bg-slate-50 px-2.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 whitespace-nowrap"
            : "select flex w-full items-center justify-between gap-2 text-left"
        }
        style={compact ? undefined : { backgroundImage: "none", paddingRight: "0.65rem" }}
        aria-expanded={open}
        aria-haspopup="listbox"
      >
        <span className="truncate">
          {compact ? `${selected.iso} ${selected.code}` : `${selected.iso} (${selected.code}) — ${selected.name}`}
        </span>
        <MaterialIcon name="expand_more" className="!text-[16px] shrink-0 text-slate-400" />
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
                    placeholder="Search country or +code..."
                    className="w-full bg-transparent text-xs text-slate-900 outline-none"
                  />
                </div>
              </div>
              <div className="max-h-56 overflow-y-auto py-1">
                {filtered.length > 0 ? (
                  filtered.map((c) => {
                    const active = c.iso === selected.iso && c.code === selected.code;
                    return (
                      <button
                        key={`${c.iso}-${c.code}`}
                        type="button"
                        role="option"
                        aria-selected={active}
                        onClick={() => {
                          onChange(c);
                          setOpen(false);
                          setQuery("");
                        }}
                        className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs transition-colors ${
                          active ? "bg-blue-50 font-semibold text-blue-700" : "text-slate-700 hover:bg-slate-50"
                        }`}
                      >
                        <span className="truncate">
                          <strong className="mr-1">{c.code}</strong> {c.name} ({c.iso})
                        </span>
                        {active ? <MaterialIcon name="check" className="!text-[15px] text-blue-600 shrink-0" /> : null}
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
