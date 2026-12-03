"use client";

import { FormEvent, useCallback, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { GuestPicker } from "@/components/home/search/GuestPicker";
import { SearchSubmitButton } from "@/components/home/search/FieldBox";
import { SearchDropdown, SearchField } from "@/components/home/search/SearchField";
import { MaterialIcon } from "@/components/ui/MaterialIcon";
import { destinationNames } from "@/data/mock/tours";
import { DatePicker } from "@/components/ui/DatePicker";
import { buildToursSearchHref } from "@/lib/tours/search-url";
import type { ProductKind } from "@/types/tours";

const durationOptions = [
  { value: "", label: "Any Duration", icon: "all_inclusive" },
  { value: "1", label: "1 Day", icon: "today" },
  { value: "2-3", label: "2–3 Days", icon: "date_range" },
  { value: "4-7", label: "4–7 Days", icon: "calendar_month" },
  { value: "8-14", label: "8–14 Days", icon: "calendar_view_week" },
  { value: "15+", label: "15+ Days", icon: "event_repeat" },
];

const tourTypeOptions = [
  { value: "", label: "Any Type", icon: "apps" },
  { value: "adventure", label: "Adventure", icon: "hiking" },
  { value: "cultural", label: "Cultural", icon: "museum" },
  { value: "beach", label: "Beach & Relax", icon: "beach_access" },
  { value: "city", label: "City Tours", icon: "location_city" },
  { value: "wildlife", label: "Wildlife", icon: "pets" },
  { value: "cruise", label: "Cruise", icon: "directions_boat" },
];

type Props = {
  initialDestination?: string;
  initialDate?: string;
  initialAdults?: number;
  initialChildren?: number;
  initialDuration?: string;
  initialType?: string;
  compact?: boolean;
  kind?: ProductKind;
};

export function TourSearchForm({
  initialDestination = "",
  initialDate = "",
  initialAdults = 1,
  initialChildren = 0,
  initialDuration = "",
  initialType = "",
  kind = "tour",
}: Props) {
  const router = useRouter();
  const [dest, setDest] = useState(initialDestination);
  const [destOpen, setDestOpen] = useState(false);
  const [destQuery, setDestQuery] = useState("");
  const [startDate, setStartDate] = useState(initialDate);
  const [duration, setDuration] = useState(initialDuration);
  const [durationOpen, setDurationOpen] = useState(false);
  const [tourType, setTourType] = useState(initialType);
  const [typeOpen, setTypeOpen] = useState(false);
  const [guests, setGuests] = useState({ adults: initialAdults, children: initialChildren });
  const [loading, setLoading] = useState(false);

  const filtered = useMemo(
    () => destinationNames.filter((d) => d.toLowerCase().includes(destQuery.toLowerCase())),
    [destQuery],
  );

  const closeAll = useCallback(() => {
    setDestOpen(false);
    setDurationOpen(false);
    setTypeOpen(false);
  }, []);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLoading(true);
    const href = buildToursSearchHref({
      destination: dest || undefined,
      date: startDate || undefined,
      adults: guests.adults,
      children: guests.children,
      duration: duration || undefined,
      type: tourType || undefined,
      kind,
    });
    router.push(href);
    setLoading(false);
  };

  const durationLabel = durationOptions.find((o) => o.value === duration)?.label ?? "Any Duration";
  const typeLabel = tourTypeOptions.find((o) => o.value === tourType)?.label ?? "Any Type";

  return (
    <form className="space-y-4" onSubmit={onSubmit}>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 lg:[grid-template-columns:1.6fr_1fr_1fr_1fr_1fr_150px] items-start">
        <SearchField
          label="Destination"
          placeholder="Search By City"
          valueText={dest}
          open={destOpen}
          onToggle={() => {
            closeAll();
            setDestOpen((v) => !v);
          }}
          icon="location_on"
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
              {(destQuery.trim().length < 1 ? destinationNames : filtered).map((d) => (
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
                  <span className="w-9 h-9 rounded-lg flex-shrink-0 bg-blue-50 flex items-center justify-center">
                    <MaterialIcon name="map" className="!text-[18px] text-blue-400" />
                  </span>
                  <span className="text-sm font-semibold text-slate-900 truncate">{d}</span>
                </button>
              ))}
              {destQuery.trim().length >= 1 && filtered.length === 0 && (
                <div className="px-4 py-4 text-center text-sm text-slate-400">No destinations found</div>
              )}
            </div>
          </SearchDropdown>
        </SearchField>

        <div className="field-box min-w-0">
          <span className="field-box-icon text-[#a3a3a3]">
            <MaterialIcon name="calendar_month" />
          </span>
          <span className="field-box-content">
            <span className="field-box-label">Start Date</span>
            <DatePicker
              variant="field"
              name="start_date"
              value={startDate}
              onChange={setStartDate}
              placeholder="Select date"
            />
          </span>
        </div>

        <SearchField
          label="Duration"
          icon="schedule"
          open={durationOpen}
          onToggle={() => {
            const next = !durationOpen;
            closeAll();
            setDurationOpen(next);
          }}
          valueText={durationLabel}
          placeholder="Any Duration"
        >
          <SearchDropdown onClose={() => setDurationOpen(false)}>
            <div className="py-1 max-h-60 overflow-y-auto">
              {durationOptions.map((opt) => (
                <button
                  key={opt.value || "any"}
                  type="button"
                  className={`w-full flex items-center gap-2 px-3 py-2.5 text-sm text-start hover:bg-slate-50 transition-colors ${
                    duration === opt.value ? "text-[var(--color-primary)]" : "text-slate-700"
                  }`}
                  onClick={() => {
                    setDuration(opt.value);
                    setDurationOpen(false);
                  }}
                >
                  <MaterialIcon
                    name={opt.icon}
                    className={`!text-[18px] ${
                      duration === opt.value ? "text-[var(--color-primary)]" : "text-slate-400"
                    }`}
                  />
                  <span className="flex-1 whitespace-nowrap">{opt.label}</span>
                </button>
              ))}
            </div>
          </SearchDropdown>
        </SearchField>

        <SearchField
          label="Tour Type"
          icon="category"
          open={typeOpen}
          onToggle={() => {
            const next = !typeOpen;
            closeAll();
            setTypeOpen(next);
          }}
          valueText={typeLabel}
          placeholder="Any Type"
        >
          <SearchDropdown onClose={() => setTypeOpen(false)}>
            <div className="py-1 max-h-60 overflow-y-auto">
              {tourTypeOptions.map((opt) => (
                <button
                  key={opt.value || "any"}
                  type="button"
                  className={`w-full flex items-center gap-2 px-3 py-2.5 text-sm text-start hover:bg-slate-50 transition-colors ${
                    tourType === opt.value ? "text-[var(--color-primary)]" : "text-slate-700"
                  }`}
                  onClick={() => {
                    setTourType(opt.value);
                    setTypeOpen(false);
                  }}
                >
                  <MaterialIcon
                    name={opt.icon}
                    className={`!text-[18px] ${
                      tourType === opt.value ? "text-[var(--color-primary)]" : "text-slate-400"
                    }`}
                  />
                  <span className="flex-1 whitespace-nowrap">{opt.label}</span>
                </button>
              ))}
            </div>
          </SearchDropdown>
        </SearchField>

        <div className="relative col-span-1 md:col-span-2 lg:col-span-1">
          <GuestPicker
            adults={guests.adults}
            childCount={guests.children}
            onChange={setGuests}
            label="Travelers"
            summaryMode="traveler"
          />
        </div>
        <SearchSubmitButton loading={loading} />
      </div>
    </form>
  );
}
