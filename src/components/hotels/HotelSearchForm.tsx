"use client";

import { FormEvent, useCallback, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { GuestPicker } from "@/components/home/search/GuestPicker";
import { SearchSubmitButton } from "@/components/home/search/FieldBox";
import { SearchDropdown, SearchField } from "@/components/home/search/SearchField";
import { MaterialIcon } from "@/components/ui/MaterialIcon";
import { DateRangePicker } from "@/components/ui/DateRangePicker";
import { buildHotelsSearchHref } from "@/lib/hotels/search-url";

const cities = [
  "Dubai",
  "Abu Dhabi",
  "Sharjah",
  "Riyadh",
  "Jeddah",
  "Doha",
  "Istanbul",
  "London",
  "Paris",
];

const nationalities = [
  "United Arab Emirates",
  "Saudi Arabia",
  "United Kingdom",
  "United States",
  "India",
  "Pakistan",
  "Egypt",
  "Germany",
  "France",
];

type Props = {
  initialDestination?: string;
  initialCheckIn?: string;
  initialCheckOut?: string;
  initialAdults?: number;
  initialChildren?: number;
  initialRooms?: number;
  initialNationality?: string;
};

export function HotelSearchForm({
  initialDestination = "",
  initialCheckIn = "",
  initialCheckOut = "",
  initialAdults = 2,
  initialChildren = 0,
  initialRooms = 1,
  initialNationality = "",
}: Props) {
  const router = useRouter();
  const [dest, setDest] = useState(initialDestination);
  const [destOpen, setDestOpen] = useState(false);
  const [destQuery, setDestQuery] = useState("");
  const [checkIn, setCheckIn] = useState(initialCheckIn);
  const [checkOut, setCheckOut] = useState(initialCheckOut);
  const [guests, setGuests] = useState({ adults: initialAdults, children: initialChildren });
  const [rooms, setRooms] = useState(initialRooms);
  const [nationality, setNationality] = useState(initialNationality);
  const [natOpen, setNatOpen] = useState(false);
  const [loading, setLoading] = useState(false);

  const filtered = useMemo(
    () => cities.filter((c) => c.toLowerCase().includes(destQuery.toLowerCase())),
    [destQuery],
  );

  const closeAll = useCallback(() => {
    setDestOpen(false);
    setNatOpen(false);
  }, []);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLoading(true);
    router.push(
      buildHotelsSearchHref({
        destination: dest || undefined,
        checkIn: checkIn || undefined,
        checkOut: checkOut || undefined,
        adults: guests.adults,
        children: guests.children,
        rooms,
        nationality: nationality || undefined,
      }),
    );
    setLoading(false);
  };

  return (
    <form className="space-y-4" onSubmit={onSubmit}>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 lg:[grid-template-columns:1.2fr_1.7fr_1.1fr_1fr_140px] items-stretch">
        <SearchField
          label="Destination"
          placeholder="Search By City"
          valueText={dest}
          open={destOpen}
          icon="location_on"
          onToggle={() => {
            closeAll();
            setDestOpen((v) => !v);
          }}
        >
          <SearchDropdown
            onClose={() => {
              setDestOpen(false);
              setDestQuery("");
            }}
          >
            <div className="px-3 pt-3 pb-2 min-w-0">
              <div className="flex items-center gap-2 min-w-0 bg-slate-50 rounded-lg px-3 py-2 border border-slate-200 focus-within:border-[#1570ef] transition-colors">
                <MaterialIcon name="search" className="!text-[16px] text-slate-400 flex-shrink-0" />
                <input
                  autoFocus
                  className="min-w-0 flex-1 outline-none text-sm bg-transparent"
                  placeholder="Search By City"
                  value={destQuery}
                  onChange={(e) => setDestQuery(e.target.value)}
                />
              </div>
            </div>
            <div className="max-h-60 overflow-y-auto pb-1">
              {(destQuery.trim().length < 1 ? cities : filtered).map((d) => (
                <button
                  key={d}
                  type="button"
                  className="w-full flex items-center gap-3 px-3 py-3 text-start hover:bg-slate-50"
                  onClick={() => {
                    setDest(d);
                    setDestOpen(false);
                    setDestQuery("");
                  }}
                >
                  <span className="text-sm font-semibold text-slate-900 truncate">{d}</span>
                </button>
              ))}
            </div>
          </SearchDropdown>
        </SearchField>

        <DateRangePicker
          variant="field"
          start={checkIn}
          end={checkOut}
          onChange={(next) => {
            setCheckIn(next.start);
            setCheckOut(next.end);
          }}
          startLabel="Check-in"
          endLabel="Check-out"
        />

        <GuestPicker
          adults={guests.adults}
          childCount={guests.children}
          rooms={rooms}
          onRoomsChange={setRooms}
          summaryMode="stay"
          label="Guests & Rooms"
          onChange={(next) => setGuests({ adults: next.adults, children: next.children })}
        />

        <SearchField
          label="Nationality"
          placeholder="Select nationality"
          valueText={nationality}
          open={natOpen}
          icon="public"
          onToggle={() => {
            closeAll();
            setNatOpen((v) => !v);
          }}
        >
          <SearchDropdown onClose={() => setNatOpen(false)}>
            <div className="max-h-60 overflow-y-auto py-1">
              {nationalities.map((n) => (
                <button
                  key={n}
                  type="button"
                  className="w-full px-3 py-2.5 text-start text-sm hover:bg-slate-50"
                  onClick={() => {
                    setNationality(n);
                    setNatOpen(false);
                  }}
                >
                  {n}
                </button>
              ))}
            </div>
          </SearchDropdown>
        </SearchField>

        <SearchSubmitButton loading={loading} label="Search" />
      </div>
    </form>
  );
}
