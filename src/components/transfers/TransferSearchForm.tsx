"use client";

import { FormEvent, useCallback, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { SearchSubmitButton } from "@/components/home/search/FieldBox";
import { SearchDropdown, SearchField } from "@/components/home/search/SearchField";
import { MaterialIcon } from "@/components/ui/MaterialIcon";
import { DatePicker } from "@/components/ui/DatePicker";
import { buildTransfersSearchHref } from "@/lib/transfers/search-url";

const locations = [
  "Dubai International Airport (DXB)",
  "Dubai Marina",
  "Downtown Dubai",
  "Abu Dhabi International Airport (AUH)",
  "Sharjah International Airport (SHJ)",
  "Riyadh King Khalid Airport (RUH)",
  "Jeddah King Abdulaziz Airport (JED)",
  "Doha Hamad Airport (DOH)",
];

const times = Array.from({ length: 48 }, (_, i) => {
  const h = String(Math.floor(i / 2)).padStart(2, "0");
  const m = i % 2 === 0 ? "00" : "30";
  return `${h}:${m}`;
});

type Props = {
  initialPickup?: string;
  initialDropoff?: string;
  initialDate?: string;
  initialTime?: string;
  initialPassengers?: number;
};

export function TransferSearchForm({
  initialPickup = "",
  initialDropoff = "",
  initialDate = "",
  initialTime = "10:00",
  initialPassengers = 2,
}: Props) {
  const router = useRouter();
  const [pickup, setPickup] = useState(initialPickup);
  const [dropoff, setDropoff] = useState(initialDropoff);
  const [pickupOpen, setPickupOpen] = useState(false);
  const [dropoffOpen, setDropoffOpen] = useState(false);
  const [pickupQuery, setPickupQuery] = useState("");
  const [dropoffQuery, setDropoffQuery] = useState("");
  const [date, setDate] = useState(initialDate);
  const [time, setTime] = useState(initialTime);
  const [passengers, setPassengers] = useState(initialPassengers);
  const [loading, setLoading] = useState(false);

  const pickupItems = useMemo(
    () => locations.filter((l) => l.toLowerCase().includes(pickupQuery.toLowerCase())),
    [pickupQuery],
  );
  const dropoffItems = useMemo(
    () => locations.filter((l) => l.toLowerCase().includes(dropoffQuery.toLowerCase())),
    [dropoffQuery],
  );

  const closeAll = useCallback(() => {
    setPickupOpen(false);
    setDropoffOpen(false);
  }, []);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLoading(true);
    router.push(
      buildTransfersSearchHref({
        pickup: pickup || undefined,
        dropoff: dropoff || undefined,
        date: date || undefined,
        time: time || undefined,
        passengers,
      }),
    );
    setLoading(false);
  };

  return (
    <form className="space-y-4" onSubmit={onSubmit}>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 lg:[grid-template-columns:1.4fr_1.4fr_1.1fr_0.8fr_0.7fr_140px] items-start">
        <SearchField
          label="Pick-up"
          placeholder="City or Airport"
          valueText={pickup}
          open={pickupOpen}
          icon="trip_origin"
          onToggle={() => {
            closeAll();
            setPickupOpen((v) => !v);
          }}
        >
          <SearchDropdown
            onClose={() => {
              setPickupOpen(false);
              setPickupQuery("");
            }}
          >
            <div className="px-3 pt-3 pb-2">
              <div className="flex items-center gap-2 bg-slate-50 rounded-lg px-3 py-2 border border-slate-200">
                <MaterialIcon name="search" className="!text-[16px] text-slate-400" />
                <input
                  autoFocus
                  className="flex-1 outline-none text-sm bg-transparent"
                  placeholder="City or Airport"
                  value={pickupQuery}
                  onChange={(e) => setPickupQuery(e.target.value)}
                />
              </div>
            </div>
            <div className="max-h-60 overflow-y-auto pb-1">
              {(pickupQuery.trim() ? pickupItems : locations).map((l) => (
                <button
                  key={l}
                  type="button"
                  className="w-full px-3 py-2.5 text-start text-sm hover:bg-slate-50"
                  onClick={() => {
                    setPickup(l);
                    setPickupOpen(false);
                    setPickupQuery("");
                  }}
                >
                  {l}
                </button>
              ))}
            </div>
          </SearchDropdown>
        </SearchField>

        <SearchField
          label="Drop-off"
          placeholder="City or Airport"
          valueText={dropoff}
          open={dropoffOpen}
          icon="location_on"
          onToggle={() => {
            closeAll();
            setDropoffOpen((v) => !v);
          }}
        >
          <SearchDropdown
            onClose={() => {
              setDropoffOpen(false);
              setDropoffQuery("");
            }}
          >
            <div className="px-3 pt-3 pb-2">
              <div className="flex items-center gap-2 bg-slate-50 rounded-lg px-3 py-2 border border-slate-200">
                <MaterialIcon name="search" className="!text-[16px] text-slate-400" />
                <input
                  autoFocus
                  className="flex-1 outline-none text-sm bg-transparent"
                  placeholder="City or Airport"
                  value={dropoffQuery}
                  onChange={(e) => setDropoffQuery(e.target.value)}
                />
              </div>
            </div>
            <div className="max-h-60 overflow-y-auto pb-1">
              {(dropoffQuery.trim() ? dropoffItems : locations).map((l) => (
                <button
                  key={l}
                  type="button"
                  className="w-full px-3 py-2.5 text-start text-sm hover:bg-slate-50"
                  onClick={() => {
                    setDropoff(l);
                    setDropoffOpen(false);
                    setDropoffQuery("");
                  }}
                >
                  {l}
                </button>
              ))}
            </div>
          </SearchDropdown>
        </SearchField>

        <div className="field-box min-w-0">
          <span className="field-box-icon text-[#a3a3a3]">
            <MaterialIcon name="calendar_month" />
          </span>
          <span className="field-box-content">
            <span className="field-box-label">Pick-up Date</span>
            <DatePicker
              variant="field"
              value={date}
              onChange={setDate}
              placeholder="Select date"
            />
          </span>
        </div>

        <div className="form-control">
          <label className="text-xs font-medium text-gray-600 mb-1 block">Time</label>
          <select className="select" value={time} onChange={(e) => setTime(e.target.value)}>
            {times.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </div>

        <div className="form-control">
          <label className="text-xs font-medium text-gray-600 mb-1 block">Passengers</label>
          <select
            className="select"
            value={passengers}
            onChange={(e) => setPassengers(Number(e.target.value))}
          >
            {Array.from({ length: 12 }, (_, i) => i + 1).map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </div>

        <SearchSubmitButton loading={loading} label="Search" />
      </div>
    </form>
  );
}
