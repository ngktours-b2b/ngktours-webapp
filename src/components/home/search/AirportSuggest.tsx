"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { airports, searchAirports, type Airport } from "@/data/mock/airports";
import { MaterialIcon } from "@/components/ui/MaterialIcon";

type AirportSuggestProps = {
  label: string;
  placeholder: string;
  value: Airport | null;
  onChange: (airport: Airport | null) => void;
  icon?: string;
};

export function AirportSuggest({
  label,
  placeholder,
  value,
  onChange,
  icon = "flight_takeoff",
}: AirportSuggestProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const rootRef = useRef<HTMLDivElement>(null);

  const results = useMemo(() => searchAirports(query), [query]);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [open]);

  return (
    <div className="relative" ref={rootRef}>
      <button
        type="button"
        className={`relative flex items-center h-[67px] w-full pl-11 pr-4 cursor-pointer bg-white border transition-colors duration-200 ${
          open
            ? "border-[#1570ef] border-b-0 rounded-t-lg"
            : "border-[#d8dce3] rounded-lg hover:bg-[#f2f4f7] hover:border-[#98a2b3]"
        }`}
        onClick={() => setOpen(true)}
      >
        <MaterialIcon
          name={icon}
          className="absolute left-3 top-1/2 -translate-y-1/2 !text-[20px] text-[#475467]"
        />
        <div className="flex-1 min-w-0 text-start">
          <div className="text-[11px] font-medium text-[#667085] leading-none mb-0.5">{label}</div>
          {value ? (
            <div className="text-[14px] font-medium text-[#344054] leading-tight truncate">
              {value.city} ({value.code})
            </div>
          ) : (
            <div className="text-[14px] font-medium text-[#98a2b3] leading-tight truncate">{placeholder}</div>
          )}
        </div>
      </button>

      {open && (
        <div className="absolute left-0 right-0 z-[100] min-w-0 bg-white border border-t-0 border-[#1570ef] rounded-b-lg shadow-xl overflow-x-clip overflow-y-visible">
          <div className="px-3 pt-3 pb-2 min-w-0">
            <div className="flex items-center gap-2 min-w-0 bg-slate-50 rounded-lg px-3 py-2 border border-slate-200 focus-within:border-[#1570ef] transition-colors">
              <MaterialIcon name="search" className="!text-[16px] text-slate-400 flex-shrink-0" />
              <input
                autoFocus
                className="min-w-0 flex-1 outline-none text-sm bg-transparent text-[#344054] placeholder:text-[#98a2b3]"
                placeholder="Type city or airport"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
          </div>
          <div className="max-h-72 overflow-y-auto">
            {(query.trim().length < 2 ? airports.slice(0, 6) : results).map((a) => (
              <button
                key={a.code}
                type="button"
                className="w-full flex items-center gap-3 px-4 py-3 text-start hover:bg-slate-50 border-b border-slate-50 last:border-0"
                onClick={() => {
                  onChange(a);
                  setOpen(false);
                  setQuery("");
                }}
              >
                <span className="font-bold text-sm text-[#1570ef] w-10">{a.code}</span>
                <span className="min-w-0">
                  <span className="block text-sm font-medium text-[#344054] truncate">
                    {a.city}, {a.country}
                  </span>
                  <span className="block text-xs text-slate-400 truncate">{a.name}</span>
                </span>
              </button>
            ))}
            {query.trim().length >= 2 && results.length === 0 && (
              <div className="px-4 py-4 text-center text-sm text-slate-400">No airports found</div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
