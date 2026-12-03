"use client";

import { FormEvent, useState } from "react";
import { DateField } from "./DateField";
import { GuestPicker } from "./GuestPicker";
import { SearchSubmitButton } from "./FieldBox";
import { MaterialIcon } from "@/components/ui/MaterialIcon";

type RouteSearchPanelProps = {
  fromLabel?: string;
  toLabel?: string;
  icon?: string;
  logKey: string;
};

/** Shared shell for Bus / Ferries / Rail panels */
export function RouteSearchPanel({
  fromLabel = "From",
  toLabel = "To",
  icon = "trip_origin",
  logKey,
}: RouteSearchPanelProps) {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [date, setDate] = useState("");
  const [guests, setGuests] = useState({ adults: 1, children: 0 });
  const [loading, setLoading] = useState(false);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLoading(true);
    await new Promise((r) => setTimeout(r, 500));
    setLoading(false);
    console.info(`${logKey} search (mock)`, { from, to, date, guests });
  };

  return (
    <form className="space-y-4" onSubmit={onSubmit}>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 lg:[grid-template-columns:1.2fr_1.2fr_1fr_1fr_150px]">
        <label className="relative flex items-center h-[67px] pl-11 pr-4 bg-white border border-[#d8dce3] rounded-lg hover:bg-[#f2f4f7] hover:border-[#98a2b3] focus-within:border-[#1570ef] focus-within:bg-white transition-colors duration-200">
          <MaterialIcon
            name={icon}
            className="absolute left-3 top-1/2 -translate-y-1/2 !text-[20px] text-[#475467]"
          />
          <div className="flex-1 min-w-0">
            <div className="text-[11px] font-medium text-[#667085] leading-none mb-0.5">{fromLabel}</div>
            <input
              className="w-full border-0 outline-none text-[14px] font-medium text-[#344054] placeholder:text-[#98a2b3] placeholder:font-medium"
              placeholder="Departure city"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
            />
          </div>
        </label>
        <label className="relative flex items-center h-[67px] pl-11 pr-4 bg-white border border-[#d8dce3] rounded-lg hover:bg-[#f2f4f7] hover:border-[#98a2b3] focus-within:border-[#1570ef] focus-within:bg-white transition-colors duration-200">
          <MaterialIcon
            name="location_on"
            className="absolute left-3 top-1/2 -translate-y-1/2 !text-[20px] text-[#475467]"
          />
          <div className="flex-1 min-w-0">
            <div className="text-[11px] font-medium text-[#667085] leading-none mb-0.5">{toLabel}</div>
            <input
              className="w-full border-0 outline-none text-[14px] font-medium text-[#344054] placeholder:text-[#98a2b3] placeholder:font-medium"
              placeholder="Arrival city"
              value={to}
              onChange={(e) => setTo(e.target.value)}
            />
          </div>
        </label>
        <DateField label="Date" value={date} onChange={setDate} />
        <GuestPicker adults={guests.adults} childCount={guests.children} onChange={setGuests} />
        <SearchSubmitButton loading={loading} />
      </div>
    </form>
  );
}

export function BusSearchPanel() {
  return <RouteSearchPanel icon="directions_bus" logKey="Bus" />;
}

export function FerrySearchPanel() {
  return <RouteSearchPanel icon="directions_boat" logKey="Ferry" />;
}

export function RailSearchPanel() {
  return <RouteSearchPanel icon="train" logKey="Rail" />;
}
