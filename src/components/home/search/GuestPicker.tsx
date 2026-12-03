"use client";

import { useEffect, useRef, useState } from "react";
import { MaterialIcon } from "@/components/ui/MaterialIcon";

type GuestPickerProps = {
  adults: number;
  childCount: number;
  onChange: (next: { adults: number; children: number }) => void;
  label?: string;
  rooms?: number;
  onRoomsChange?: (rooms: number) => void;
  /** "stay" → "2 Guests, 1 Room"; default travelers/passengers style */
  summaryMode?: "default" | "stay" | "traveler";
};

function GuestRow({
  title,
  hint,
  value,
  min,
  onDec,
  onInc,
}: {
  title: string;
  hint?: string;
  value: number;
  min: number;
  onDec: () => void;
  onInc: () => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3 py-2.5">
      <div className="min-w-0">
        <div className="text-sm font-medium text-[#344054]">{title}</div>
        {hint ? <div className="text-[11px] text-[#98a2b3] mt-0.5">{hint}</div> : null}
      </div>
      <div className="flex items-center gap-2 flex-shrink-0">
        <button
          type="button"
          className="w-8 h-8 inline-flex items-center justify-center rounded-full border border-[#d8dce3] text-[#475467] disabled:opacity-40 hover:border-[#98a2b3]"
          disabled={value <= min}
          onClick={onDec}
          aria-label={`Decrease ${title}`}
        >
          <MaterialIcon name="remove" className="!text-[16px]" />
        </button>
        <span className="w-5 text-center text-sm font-semibold text-[#344054]">{value}</span>
        <button
          type="button"
          className="w-8 h-8 inline-flex items-center justify-center rounded-full border border-[#d8dce3] text-[#475467] hover:border-[#98a2b3]"
          onClick={onInc}
          aria-label={`Increase ${title}`}
        >
          <MaterialIcon name="add" className="!text-[16px]" />
        </button>
      </div>
    </div>
  );
}

export function GuestPicker({
  adults,
  childCount,
  onChange,
  label = "Travelers",
  rooms,
  onRoomsChange,
  summaryMode = "default",
}: GuestPickerProps) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const totalGuests = adults + childCount;
  let summary: string;
  if (summaryMode === "stay" && rooms != null) {
    summary = `${totalGuests} Guest${totalGuests !== 1 ? "s" : ""}, ${rooms} Room${rooms !== 1 ? "s" : ""}`;
  } else if (summaryMode === "traveler") {
    summary = `${totalGuests} Traveler${totalGuests !== 1 ? "s" : ""}`;
  } else {
    summary = [
      `${adults} Adult${adults !== 1 ? "s" : ""}`,
      childCount > 0 ? `${childCount} Child${childCount !== 1 ? "ren" : ""}` : null,
      rooms != null ? `${rooms} Room${rooms !== 1 ? "s" : ""}` : null,
    ]
      .filter(Boolean)
      .join(", ");
  }

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        className={`relative flex items-center h-[67px] w-full pl-11 pr-4 cursor-pointer bg-white border transition-colors duration-200 ${
          open
            ? "border-[#1570ef] border-b-0 rounded-t-lg"
            : "border-[#d8dce3] rounded-lg hover:bg-[#f2f4f7] hover:border-[#98a2b3]"
        }`}
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
      >
        <MaterialIcon
          name="group"
          className="absolute left-3 top-1/2 -translate-y-1/2 !text-[20px] text-[#475467]"
        />
        <div className="flex-1 min-w-0 text-start">
          <div className="text-[11px] font-medium text-[#667085] leading-none mb-0.5">{label}</div>
          <div className="text-[14px] font-medium text-[#344054] leading-tight truncate">{summary}</div>
        </div>
        <MaterialIcon
          name="expand_more"
          className={`!text-[20px] text-[#667085] ml-2 flex-shrink-0 transition-transform duration-200 ${
            open ? "rotate-180" : ""
          }`}
        />
      </button>

      {open && (
        <div className="absolute left-0 right-0 z-50 bg-white border border-t-0 border-[#1570ef] rounded-b-lg p-3 shadow-xl min-w-[240px]">
          <GuestRow
            title="Adults"
            hint="18+ years"
            value={adults}
            min={1}
            onDec={() => onChange({ adults: Math.max(1, adults - 1), children: childCount })}
            onInc={() => onChange({ adults: adults + 1, children: childCount })}
          />
          <GuestRow
            title="Children"
            hint="Two to seventeen years"
            value={childCount}
            min={0}
            onDec={() => onChange({ adults, children: Math.max(0, childCount - 1) })}
            onInc={() => onChange({ adults, children: childCount + 1 })}
          />
          {rooms != null && onRoomsChange ? (
            <GuestRow
              title="Rooms"
              value={rooms}
              min={1}
              onDec={() => onRoomsChange(Math.max(1, rooms - 1))}
              onInc={() => onRoomsChange(rooms + 1)}
            />
          ) : null}
        </div>
      )}
    </div>
  );
}
