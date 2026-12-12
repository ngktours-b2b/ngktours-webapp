"use client";

import { useMemo, useState } from "react";
import { MaterialIcon } from "@/components/ui/MaterialIcon";
import { TOUR_MASTER_ICON_OPTIONS } from "@/lib/cms/tours-master-icons";

type Props = {
  value: string;
  onChange: (icon: string) => void;
  disabled?: boolean;
  label?: string;
};

export function IconPicker({
  value,
  onChange,
  disabled = false,
  label = "Icon",
}: Props) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return TOUR_MASTER_ICON_OPTIONS;
    return TOUR_MASTER_ICON_OPTIONS.filter(
      (opt) =>
        opt.name.toLowerCase().includes(term) ||
        opt.label.toLowerCase().includes(term),
    );
  }, [query]);

  const currentOption = TOUR_MASTER_ICON_OPTIONS.find((opt) => opt.name === value);

  return (
    <div className="relative text-sm">
      <span className="mb-1 block font-medium text-slate-700">{label}</span>
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-label={`Choose ${label.toLowerCase()}`}
        className="flex w-full items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-left text-sm text-slate-800 hover:bg-slate-50 disabled:opacity-60"
      >
        <span className="inline-flex items-center gap-2 truncate">
          <MaterialIcon name={value || "category"} className="!text-[18px] text-slate-700" />
          <span className="truncate">{currentOption?.label ?? value}</span>
          <span className="font-mono text-xs text-slate-400">{value}</span>
        </span>
        <MaterialIcon
          name={open ? "expand_less" : "expand_more"}
          className="!text-[18px] text-slate-400"
        />
      </button>

      {open ? (
        <div className="absolute z-30 mt-1 w-full min-w-[260px] rounded-xl border border-slate-200 bg-white p-2 shadow-lg">
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search icons..."
            aria-label="Search icons"
            className="mb-2 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
          />
          <div className="grid max-h-56 grid-cols-3 gap-1 overflow-y-auto">
            {filtered.map((opt) => {
              const selected = opt.name === value;
              return (
                <button
                  key={opt.name}
                  type="button"
                  onClick={() => {
                    onChange(opt.name);
                    setOpen(false);
                    setQuery("");
                  }}
                  className={`flex flex-col items-center gap-1 rounded-lg border px-2 py-2 text-center text-[11px] transition ${
                    selected
                      ? "border-blue-500 bg-blue-50 text-blue-700"
                      : "border-transparent text-slate-600 hover:border-slate-200 hover:bg-slate-50"
                  }`}
                >
                  <MaterialIcon name={opt.name} className="!text-[20px]" />
                  <span className="w-full truncate">{opt.label}</span>
                </button>
              );
            })}
            {filtered.length === 0 ? (
              <div className="col-span-3 py-4 text-center text-xs text-slate-400">
                No matching icons.
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
