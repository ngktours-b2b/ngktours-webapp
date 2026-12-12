"use client";

import { FormEvent, useCallback, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { GuestPicker } from "./GuestPicker";
import { SearchSubmitButton } from "./FieldBox";
import { SearchDropdown, SearchField } from "./SearchField";
import { MaterialIcon } from "@/components/ui/MaterialIcon";
import { DatePicker } from "@/components/ui/DatePicker";
import { findServiceField, optionLabels } from "@/lib/cms/search-filters/storefront";
import { buildToursSearchHref } from "@/lib/tours/search-url";
import type { SearchFilterFieldConfig } from "@/types/search-filters";
import type { ProductKind } from "@/types/tours";

const FALLBACK_DESTINATIONS = [
  "Dubai",
  "Abu Dhabi",
  "Istanbul",
  "Cairo",
  "Bali",
  "Maldives",
  "Paris",
  "London",
  "Bangkok",
  "Singapore",
];

const FALLBACK_DURATION_OPTIONS = [
  { value: "", label: "Any Duration", icon: "all_inclusive" },
  { value: "1", label: "1 Day", icon: "today" },
  { value: "2-3", label: "2–3 Days", icon: "date_range" },
  { value: "4-7", label: "4–7 Days", icon: "calendar_month" },
  { value: "8-14", label: "8–14 Days", icon: "calendar_view_week" },
  { value: "15+", label: "15+ Days", icon: "event_repeat" },
];

const FALLBACK_TYPE_OPTIONS = [
  { value: "", label: "Any Type", icon: "apps" },
  { value: "adventure", label: "Adventure", icon: "hiking" },
  { value: "cultural", label: "Cultural", icon: "museum" },
  { value: "beach", label: "Beach & Relax", icon: "beach_access" },
  { value: "city", label: "City Tours", icon: "location_city" },
  { value: "wildlife", label: "Wildlife", icon: "pets" },
  { value: "cruise", label: "Cruise", icon: "directions_boat" },
];

const DURATION_ICONS: Record<string, string> = {
  "": "all_inclusive",
  "1": "today",
  "2-3": "date_range",
  "4-7": "calendar_month",
  "8-14": "calendar_view_week",
  "15+": "event_repeat",
};

const TYPE_ICONS: Record<string, string> = {
  "": "apps",
  adventure: "hiking",
  cultural: "museum",
  beach: "beach_access",
  city: "location_city",
  wildlife: "pets",
  cruise: "directions_boat",
};

function CalendarIcon() {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 22 22" fill="none" aria-hidden>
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

type Props = {
  kind?: ProductKind;
  /** When provided, only these visible hero fields render (CMS published config). */
  heroFields?: SearchFilterFieldConfig[];
  /** Live active CMS destinations (tours only). */
  cmsDestinations?: string[];
  /** Live enabled CMS tour categories (tours only). */
  cmsCategories?: Array<{ value: string; label: string }>;
};

export function TourSearchPanel({
  kind = "tour",
  heroFields,
  cmsDestinations,
  cmsCategories,
}: Props = {}) {
  const router = useRouter();
  const [dest, setDest] = useState("");
  const [destOpen, setDestOpen] = useState(false);
  const [destQuery, setDestQuery] = useState("");
  const [startDate, setStartDate] = useState("");
  const [duration, setDuration] = useState("");
  const [durationOpen, setDurationOpen] = useState(false);
  const [tourType, setTourType] = useState("");
  const [typeOpen, setTypeOpen] = useState(false);
  const [guests, setGuests] = useState({ adults: 1, children: 0 });
  const [loading, setLoading] = useState(false);

  const showAll = heroFields == null;
  const destinationField = findServiceField(heroFields ?? [], "destination");
  const dateField = findServiceField(heroFields ?? [], "date");
  const durationField = findServiceField(heroFields ?? [], "duration");
  const typeField = findServiceField(heroFields ?? [], "type");
  const guestsField = findServiceField(heroFields ?? [], "guests");

  const showDestination = showAll || Boolean(destinationField);
  const showDate = showAll || Boolean(dateField);
  const showDuration = showAll || Boolean(durationField);
  const showType = showAll || Boolean(typeField);
  // Guests stay visible so panel submission/validation cannot break.
  const showGuests = true;

  const destinations = useMemo(() => {
    if (cmsDestinations && cmsDestinations.length > 0) return cmsDestinations;
    const fromConfig = optionLabels(destinationField)
      .map((option) => option.value)
      .filter(Boolean);
    return fromConfig.length > 0 ? fromConfig : FALLBACK_DESTINATIONS;
  }, [cmsDestinations, destinationField]);

  const durationOptions = useMemo(() => {
    const fromConfig = optionLabels(durationField);
    if (fromConfig.length === 0) return FALLBACK_DURATION_OPTIONS;
    return fromConfig.map((option) => ({
      ...option,
      icon: DURATION_ICONS[option.value] ?? "schedule",
    }));
  }, [durationField]);

  const tourTypeOptions = useMemo(() => {
    if (cmsCategories && cmsCategories.length > 0) {
      return [
        { value: "", label: "Any Type", icon: "apps" },
        ...cmsCategories.map((c) => ({
          value: c.value,
          label: c.label,
          icon: TYPE_ICONS[c.value] ?? "category",
        })),
      ];
    }
    const fromConfig = optionLabels(typeField);
    if (fromConfig.length === 0) return FALLBACK_TYPE_OPTIONS;
    return fromConfig.map((option) => ({
      ...option,
      icon: TYPE_ICONS[option.value] ?? "category",
    }));
  }, [cmsCategories, typeField]);

  const filtered = destinations.filter((d) =>
    d.toLowerCase().includes(destQuery.toLowerCase()),
  );

  const closeAll = useCallback(() => {
    setDestOpen(false);
    setDurationOpen(false);
    setTypeOpen(false);
  }, []);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLoading(true);
    router.push(
      buildToursSearchHref({
        destination: showDestination ? dest || undefined : undefined,
        date: showDate ? startDate || undefined : undefined,
        adults: guests.adults,
        children: guests.children,
        duration: showDuration ? duration || undefined : undefined,
        type: showType ? tourType || undefined : undefined,
        kind,
      }),
    );
    setLoading(false);
  };

  const durationLabel =
    durationOptions.find((o) => o.value === duration)?.label ?? "Any Duration";
  const typeLabel =
    tourTypeOptions.find((o) => o.value === tourType)?.label ?? "Any Type";

  return (
    <form className="space-y-4" onSubmit={onSubmit}>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 lg:[grid-template-columns:1.6fr_1fr_1fr_1fr_1fr_150px] items-start">
        {showDestination ? (
          <SearchField
            label={destinationField?.label.en || "Destination"}
            placeholder="Search By City"
            valueText={dest}
            open={destOpen}
            onToggle={() => {
              closeAll();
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
                {(destQuery.trim().length < 1 ? destinations : filtered).map((d) => (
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
        ) : null}

        {showDate ? (
          <div
            className={`field-box min-w-0 ${kind === "tour" ? "mock-unwired" : ""}`}
            title={kind === "tour" ? "Availability filtering is not wired yet" : undefined}
          >
            <span className="field-box-icon text-[#a3a3a3]">
              <CalendarIcon />
            </span>
            <span className="field-box-content">
              <span className="field-box-label">{dateField?.label.en || "Start Date"}</span>
              <DatePicker
                variant="field"
                name="start_date"
                value={startDate}
                onChange={setStartDate}
                placeholder="Select date"
              />
            </span>
          </div>
        ) : null}

        {showDuration ? (
          <SearchField
            label={durationField?.label.en || "Duration"}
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
                    {duration === opt.value && (
                      <MaterialIcon name="check_circle" className="!text-[18px] text-[var(--color-primary)]" />
                    )}
                  </button>
                ))}
              </div>
            </SearchDropdown>
          </SearchField>
        ) : null}

        {showType ? (
          <SearchField
            label={typeField?.label.en || (kind === "package" ? "Package Type" : "Tour Type")}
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
                    {tourType === opt.value && (
                      <MaterialIcon name="check_circle" className="!text-[18px] text-[var(--color-primary)]" />
                    )}
                  </button>
                ))}
              </div>
            </SearchDropdown>
          </SearchField>
        ) : null}

        {showGuests ? (
          <div
            className={`relative col-span-1 md:col-span-2 lg:col-span-1 ${kind === "tour" ? "mock-unwired" : ""}`}
            title={kind === "tour" ? "Capacity filtering is not wired yet" : undefined}
          >
            <GuestPicker
              adults={guests.adults}
              childCount={guests.children}
              onChange={setGuests}
              label={guestsField?.label.en || "Travelers"}
              summaryMode="traveler"
            />
          </div>
        ) : null}
        <SearchSubmitButton loading={loading} />
      </div>
    </form>
  );
}
