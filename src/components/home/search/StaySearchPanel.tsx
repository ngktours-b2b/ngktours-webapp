"use client";

import { FormEvent, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { GuestPicker } from "./GuestPicker";
import { SearchSubmitButton } from "./FieldBox";
import { SearchDropdown, SearchField } from "./SearchField";
import { CountryFlag } from "@/components/ui/CountryFlag";
import { MaterialIcon } from "@/components/ui/MaterialIcon";
import { DateRangePicker } from "@/components/ui/DateRangePicker";
import { useGlobalCountries } from "@/lib/global-items/countries/global-countries-context";
import {
  filterGlobalCountries,
  resolveCountryCode,
  resolveCountryDisplayLabel,
} from "@/lib/global-items/countries/helpers";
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
  "Maldives",
];

function CalendarIcon({ className = "" }: { className?: string }) {
  return (
    <svg
      className={className}
      xmlns="http://www.w3.org/2000/svg"
      width="20"
      height="20"
      viewBox="0 0 22 22"
      fill="none"
      aria-hidden
    >
      <path
        d="M2.75 11C2.75 7.11093 2.75 6.08306 3.95818 4.87487C5.16637 3.66669 7.11091 3.66669 11 3.66669C14.8891 3.66669 16.8336 3.66669 18.0418 4.87487C19.25 6.08306 19.25 7.11093 19.25 11C19.25 14.8891 19.25 16.8337 18.0418 18.0418C16.8336 19.25 14.8891 19.25 11 19.25C7.11091 19.25 5.16637 19.25 3.95818 18.0418C2.75 16.8337 2.75 14.8891 2.75 11Z"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="M15.125 4.58333V2.75" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M6.875 4.58333V2.75" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M2.98047 7.33331H19.0221" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function StaySearchPanel() {
  const router = useRouter();
  const globalCountries = useGlobalCountries();
  const [city, setCity] = useState("");
  const [destOpen, setDestOpen] = useState(false);
  const [destQuery, setDestQuery] = useState("");
  const [checkIn, setCheckIn] = useState("");
  const [checkOut, setCheckOut] = useState("");
  const [guests, setGuests] = useState({ adults: 2, children: 0 });
  const [rooms, setRooms] = useState(1);
  const [nationality, setNationality] = useState("");
  const [natOpen, setNatOpen] = useState(false);
  const [natQuery, setNatQuery] = useState("");
  const [loading, setLoading] = useState(false);

  const filtered = cities.filter((c) => c.toLowerCase().includes(destQuery.toLowerCase()));
  const filteredCountries = useMemo(
    () => filterGlobalCountries(globalCountries, natQuery),
    [globalCountries, natQuery],
  );
  const selectedNationalityCode = useMemo(
    () => resolveCountryCode(nationality, globalCountries),
    [nationality, globalCountries],
  );
  const nationalityDisplayText = useMemo(
    () => resolveCountryDisplayLabel(nationality, globalCountries),
    [nationality, globalCountries],
  );

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLoading(true);
    router.push(
      buildHotelsSearchHref({
        destination: city || undefined,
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
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 lg:[grid-template-columns:1.6fr_1.6fr_1.2fr_1fr_150px] items-start">
        <SearchField
          label="Destination or Hotel Name"
          placeholder="Search By City"
          valueText={city}
          open={destOpen}
          onToggle={() => {
            setNatOpen(false);
            setDestOpen((v) => !v);
          }}
          iconNode={
            <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 22 22" fill="none" aria-hidden>
              <path
                d="M11.5132 19.0857C11.206 19.3048 10.794 19.3048 10.4868 19.0857C6.06043 15.9292 1.36177 9.43901 6.11114 4.74951C7.40775 3.46924 9.16632 2.75 11 2.75C12.8337 2.75 14.5923 3.46924 15.8889 4.74951C20.6382 9.43901 15.9396 15.9292 11.5132 19.0857Z"
                stroke="currentColor"
                strokeWidth="1.5"
              />
              <path
                d="M11.0013 11C12.0138 11 12.8346 10.1792 12.8346 9.16665C12.8346 8.15412 12.0138 7.33331 11.0013 7.33331C9.98878 7.33331 9.16797 8.15412 9.16797 9.16665C9.16797 10.1792 9.98878 11 11.0013 11Z"
                stroke="currentColor"
                strokeWidth="1.5"
              />
            </svg>
          }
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
                  className="min-w-0 flex-1 outline-none text-sm bg-transparent text-slate-700 placeholder:text-slate-400"
                  placeholder="Search By City"
                  value={destQuery}
                  onChange={(e) => setDestQuery(e.target.value)}
                />
              </div>
            </div>
            <div className="max-h-60 overflow-y-auto pb-1">
              {destQuery.trim().length < 1 ? (
                <div className="px-4 py-5 text-center text-sm text-slate-400">Type to search...</div>
              ) : (
                <>
                  {filtered.map((d) => (
                    <button
                      key={d}
                      type="button"
                      className="w-full flex items-center gap-3 px-3 py-3 text-start hover:bg-slate-50"
                      onClick={() => {
                        setCity(d);
                        setDestOpen(false);
                        setDestQuery("");
                      }}
                    >
                      <span className="w-9 h-9 rounded-lg flex-shrink-0 bg-blue-50 flex items-center justify-center">
                        <MaterialIcon name="location_on" className="!text-[18px] text-blue-400" />
                      </span>
                      <span className="min-w-0">
                        <span className="block text-sm font-semibold text-slate-900 truncate">{d}</span>
                        <span className="block text-xs text-slate-500">City</span>
                      </span>
                    </button>
                  ))}
                  {filtered.length === 0 && (
                    <div className="px-4 py-4 text-center text-sm text-slate-400">No destinations found</div>
                  )}
                </>
              )}
            </div>
          </SearchDropdown>
        </SearchField>

        <DateRangePicker
          variant="field"
          start={checkIn}
          end={checkOut}
          onChange={({ start, end }) => {
            setCheckIn(start);
            setCheckOut(end);
          }}
          startLabel="Check-in"
          endLabel="Check-out"
          startName="checkin_date"
          endName="checkout_date"
          icon={<CalendarIcon />}
        />

        <div className="relative min-w-0">
          <GuestPicker
            adults={guests.adults}
            childCount={guests.children}
            onChange={setGuests}
            label="Guests & Rooms"
            rooms={rooms}
            onRoomsChange={setRooms}
            summaryMode="stay"
          />
        </div>

        <SearchField
          label="Nationality"
          icon="flag"
          open={natOpen}
          onToggle={() => {
            setDestOpen(false);
            setNatOpen((v) => !v);
            setNatQuery("");
          }}
          valueText={nationalityDisplayText}
          placeholder="Select Nationality"
        >
          <SearchDropdown
            onClose={() => {
              setNatOpen(false);
              setNatQuery("");
            }}
          >
            <div className="px-3 pt-3 pb-2 min-w-0">
              <div className="flex items-center gap-2 min-w-0 bg-slate-50 rounded-lg px-3 py-2 border border-slate-200 focus-within:border-[#1570ef] transition-colors">
                <MaterialIcon name="search" className="!text-[16px] text-slate-400 flex-shrink-0" />
                <input
                  autoFocus
                  className="min-w-0 flex-1 outline-none text-sm bg-transparent text-slate-700 placeholder:text-slate-400"
                  placeholder="Search country or code"
                  value={natQuery}
                  onChange={(e) => setNatQuery(e.target.value)}
                />
              </div>
            </div>
            <div className="py-1 max-h-60 overflow-y-auto">
              {filteredCountries.length > 0 ? (
                filteredCountries.map((country) => {
                  const active = selectedNationalityCode === country.codeAlpha2;
                  return (
                    <button
                      key={country.codeAlpha2}
                      type="button"
                      className={`w-full flex items-center gap-2 px-3 py-2 text-sm text-start hover:bg-slate-50 ${
                        active ? "text-[var(--color-primary)] font-semibold bg-blue-50/60" : "text-slate-700"
                      }`}
                      onClick={() => {
                        setNationality(country.codeAlpha2);
                        setNatOpen(false);
                        setNatQuery("");
                      }}
                    >
                      <CountryFlag
                        codeAlpha2={country.codeAlpha2}
                        flagAsset={country.flagAsset}
                        size="sm"
                      />
                      <span className="flex-1 truncate">{country.name}</span>
                      <span className="font-mono text-[11px] text-slate-400 shrink-0">
                        {country.codeAlpha2}
                      </span>
                      {active && (
                        <MaterialIcon name="check_circle" className="!text-[18px] text-[var(--color-primary)] shrink-0" />
                      )}
                    </button>
                  );
                })
              ) : (
                <div className="px-3 py-3 text-center text-xs text-slate-400">
                  No matching countries
                </div>
              )}
            </div>
          </SearchDropdown>
        </SearchField>

        <SearchSubmitButton loading={loading} />
      </div>
    </form>
  );
}
