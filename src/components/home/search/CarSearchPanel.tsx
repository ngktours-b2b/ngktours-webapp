"use client";

import { FormEvent, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { SearchSubmitButton } from "./FieldBox";
import { SearchDropdown, SearchField } from "./SearchField";
import { MaterialIcon } from "@/components/ui/MaterialIcon";
import { DatePicker } from "@/components/ui/DatePicker";
import { buildTransfersSearchHref } from "@/lib/transfers/search-url";

type ServiceType = "rental" | "transfer" | "hourly";

const locations = [
  "Dubai International Airport (DXB)",
  "Dubai Marina",
  "Downtown Dubai",
  "Abu Dhabi International Airport (AUH)",
  "Sharjah International Airport (SHJ)",
  "Riyadh King Khalid Airport (RUH)",
  "Jeddah King Abdulaziz Airport (JED)",
  "Doha Hamad Airport (DOH)",
  "Istanbul Airport (IST)",
  "London Heathrow (LHR)",
];

const times = Array.from({ length: 48 }, (_, i) => {
  const h = String(Math.floor(i / 2)).padStart(2, "0");
  const m = i % 2 === 0 ? "00" : "30";
  return `${h}:${m}`;
});

const serviceTypes: { value: ServiceType; label: string; icon: string }[] = [
  { value: "rental", label: "Car Rental", icon: "directions_car" },
  { value: "transfer", label: "Airport Transfer", icon: "airport_shuttle" },
  { value: "hourly", label: "Hourly", icon: "schedule" },
];

function PinIcon() {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 22 22" fill="none" aria-hidden>
      <path
        d="M11.5132 19.0857C11.206 19.3048 10.794 19.3048 10.4868 19.0857C6.06043 15.9292 1.36177 9.43901 6.11114 4.74951C7.40775 3.46924 9.16632 2.75 11 2.75C12.8337 2.75 14.5923 3.46924 15.8889 4.74951C20.6382 9.43901 15.9396 15.9292 11.5132 19.0857Z"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M11.0013 11C12.0138 11 12.8346 10.1792 12.8346 9.16665C12.8346 8.15412 12.0138 7.33331 11.0013 7.33331C9.98878 7.33331 9.16797 8.15412 9.16797 9.16665C9.16797 10.1792 9.98878 11 11.0013 11Z"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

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

function LocationPicker({
  label,
  placeholder,
  value,
  open,
  onToggle,
  onSelect,
  onClose,
}: {
  label: string;
  placeholder: string;
  value: string;
  open: boolean;
  onToggle: () => void;
  onSelect: (v: string) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const filtered = locations.filter((l) => l.toLowerCase().includes(query.toLowerCase()));

  return (
    <SearchField
      label={label}
      placeholder={placeholder}
      valueText={value}
      open={open}
      onToggle={onToggle}
      iconNode={<PinIcon />}
      className="min-w-0"
    >
      <SearchDropdown
        onClose={() => {
          onClose();
          setQuery("");
        }}
      >
        <div className="px-3 pt-3 pb-2 min-w-0">
          <div className="flex items-center gap-2 min-w-0 bg-slate-50 rounded-lg px-3 py-2 border border-slate-200 focus-within:border-[#1570ef] transition-colors">
            <MaterialIcon name="search" className="!text-[16px] text-slate-400 flex-shrink-0" />
            <input
              autoFocus
              className="min-w-0 flex-1 outline-none text-sm bg-transparent text-slate-700 placeholder:text-slate-400"
              placeholder="City or Airport"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
        </div>
        <div className="max-h-60 overflow-y-auto pb-1">
          {query.trim().length < 1 ? (
            <div className="px-4 py-5 text-center text-sm text-slate-400">Type to search...</div>
          ) : (
            <>
              {filtered.map((loc) => (
                <button
                  key={loc}
                  type="button"
                  className="w-full flex items-center gap-3 px-3 py-2.5 text-start hover:bg-slate-50 transition-colors"
                  onClick={() => {
                    onSelect(loc);
                    setQuery("");
                  }}
                >
                  <MaterialIcon
                    name={loc.includes("Airport") ? "flight_takeoff" : "location_on"}
                    className="!text-[18px] text-slate-400 flex-shrink-0"
                  />
                  <span className="text-sm font-medium text-slate-900 truncate">{loc}</span>
                </button>
              ))}
              {filtered.length === 0 && (
                <div className="px-4 py-4 text-center text-sm text-slate-400">No Results found</div>
              )}
            </>
          )}
        </div>
      </SearchDropdown>
    </SearchField>
  );
}

function DateTimeSplit({
  dateLabel,
  dateName,
  dateValue,
  onDateChange,
  timeName,
  timeValue,
  onTimeChange,
  minDate,
}: {
  dateLabel: string;
  dateName: string;
  dateValue: string;
  onDateChange: (v: string) => void;
  timeName: string;
  timeValue: string;
  onTimeChange: (v: string) => void;
  minDate?: string;
}) {
  return (
    <div className="field-box field-box-split min-w-0">
      <div className="field-box-segment flex-1">
        <span className="field-box-icon text-[#a3a3a3]">
          <CalendarIcon />
        </span>
        <span className="field-box-content">
          <span className="field-box-label">{dateLabel}</span>
          <DatePicker
            variant="field"
            name={dateName}
            value={dateValue}
            onChange={onDateChange}
            min={minDate}
            placeholder="Select date"
          />
        </span>
      </div>
      <div className="field-box-divider h-full w-px !px-0 mx-1 bg-[#d8dce3]" aria-hidden />
      <label className="field-box-segment pl-9 flex-shrink-0 w-[90px]">
        <span className="field-box-icon material-symbols-outlined !left-1">schedule</span>
        <span className="field-box-content">
          <span className="field-box-label">Time</span>
          <select
            name={timeName}
            className="field-box-input cursor-pointer appearance-none bg-transparent pr-0"
            value={timeValue}
            onChange={(e) => onTimeChange(e.target.value)}
          >
            {times.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </span>
      </label>
    </div>
  );
}

export function CarSearchPanel() {
  const router = useRouter();
  const [serviceType, setServiceType] = useState<ServiceType>("rental");
  const [pickup, setPickup] = useState("");
  const [dropoff, setDropoff] = useState("");
  const [pickupOpen, setPickupOpen] = useState(false);
  const [dropoffOpen, setDropoffOpen] = useState(false);
  const [durationOpen, setDurationOpen] = useState(false);
  const [hourlyDuration, setHourlyDuration] = useState(2);
  const [pickupDate, setPickupDate] = useState("");
  const [pickupTime, setPickupTime] = useState("10:00");
  const [returnDate, setReturnDate] = useState("");
  const [returnTime, setReturnTime] = useState("10:00");
  const [loading, setLoading] = useState(false);

  const showDropoff = serviceType !== "hourly";
  const showDuration = serviceType === "hourly";
  const showReturnDateTime = serviceType === "rental";

  const pickupLabel = serviceType === "transfer" ? "From Location" : "Pick-up Location";
  const dropoffLabel = serviceType === "transfer" ? "To Location" : "Return Location";
  const dropoffPlaceholder = serviceType === "transfer" ? "City or Airport" : "Same As Pick-up";
  const returnDateLabel = serviceType === "transfer" ? "Drop-off Date" : "Drop-off Date";

  const gridColumns = useMemo(() => {
    // Dump default: pickup + dropoff + pickup DT + return DT + search
    if (serviceType === "rental") return "1fr 1fr 1fr 1fr 150px";
    // Transfer: from + to + pickup DT + search
    if (serviceType === "transfer") return "1fr 1fr 1fr 150px";
    // Hourly: pickup + duration + pickup DT + search
    return "1fr 1fr 1fr 150px";
  }, [serviceType]);

  const switchServiceType = (next: ServiceType) => {
    setServiceType(next);
    setPickupOpen(false);
    setDropoffOpen(false);
    setDurationOpen(false);
  };

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLoading(true);
    if (serviceType === "transfer") {
      router.push(
        buildTransfersSearchHref({
          pickup: pickup || undefined,
          dropoff: dropoff || undefined,
          date: pickupDate || undefined,
          time: pickupTime || undefined,
          passengers: 2,
        }),
      );
      setLoading(false);
      return;
    }
    await new Promise((r) => setTimeout(r, 600));
    setLoading(false);
    console.info("Car search (mock)", {
      serviceType,
      pickup,
      dropoff: showDropoff ? dropoff || (serviceType === "rental" ? pickup : dropoff) : undefined,
      hourlyDuration: showDuration ? hourlyDuration : undefined,
      pickupDate,
      pickupTime,
      returnDate: showReturnDateTime ? returnDate : undefined,
      returnTime: showReturnDateTime ? returnTime : undefined,
    });
  };

  return (
    <form className="space-y-3" onSubmit={onSubmit}>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
        <div className="segmented">
          {serviceTypes.map((t) => (
            <button
              key={t.value}
              type="button"
              className={`segmented-item ${serviceType === t.value ? "is-active" : ""}`}
              onClick={() => switchServiceType(t.value)}
            >
              <MaterialIcon name={t.icon} className="!text-base" />
              {t.label}
            </button>
          ))}
        </div>
      </div>

      <div
        className="car-search-grid grid grid-cols-1 md:grid-cols-2 gap-3"
        style={{ ["--car-grid-cols" as string]: gridColumns }}
      >
        <LocationPicker
          label={pickupLabel}
          placeholder="City or Airport"
          value={pickup}
          open={pickupOpen}
          onToggle={() => {
            setDropoffOpen(false);
            setDurationOpen(false);
            setPickupOpen((v) => !v);
          }}
          onSelect={(v) => {
            setPickup(v);
            setPickupOpen(false);
          }}
          onClose={() => setPickupOpen(false)}
        />

        {showDropoff && (
          <LocationPicker
            label={dropoffLabel}
            placeholder={dropoffPlaceholder}
            value={dropoff}
            open={dropoffOpen}
            onToggle={() => {
              setPickupOpen(false);
              setDurationOpen(false);
              setDropoffOpen((v) => !v);
            }}
            onSelect={(v) => {
              setDropoff(v);
              setDropoffOpen(false);
            }}
            onClose={() => setDropoffOpen(false)}
          />
        )}

        {showDuration && (
          <SearchField
            label="Duration"
            placeholder="Select hours"
            valueText={`${hourlyDuration} ${hourlyDuration === 1 ? "Hour" : "Hours"}`}
            open={durationOpen}
            onToggle={() => {
              setPickupOpen(false);
              setDropoffOpen(false);
              setDurationOpen((v) => !v);
            }}
            icon="schedule"
            className="min-w-0"
          >
            <SearchDropdown onClose={() => setDurationOpen(false)}>
              <div className="py-1 max-h-60 overflow-y-auto">
                {Array.from({ length: 12 }, (_, i) => i + 1).map((h) => (
                  <button
                    key={h}
                    type="button"
                    className={`w-full flex items-center gap-2 px-3 py-2.5 text-sm text-start hover:bg-slate-50 ${
                      hourlyDuration === h ? "text-[var(--color-primary)]" : "text-slate-700"
                    }`}
                    onClick={() => {
                      setHourlyDuration(h);
                      setDurationOpen(false);
                    }}
                  >
                    <MaterialIcon name="schedule" className="!text-sm" />
                    <span className="flex-1">
                      {h} {h === 1 ? "Hour" : "Hours"}
                    </span>
                    {hourlyDuration === h && (
                      <MaterialIcon name="check_circle" className="!text-[18px] text-[var(--color-primary)]" />
                    )}
                  </button>
                ))}
              </div>
            </SearchDropdown>
          </SearchField>
        )}

        <DateTimeSplit
          dateLabel="Pick-up Date"
          dateName="pickup_date"
          dateValue={pickupDate}
          onDateChange={setPickupDate}
          timeName="pickup_time"
          timeValue={pickupTime}
          onTimeChange={setPickupTime}
        />

        {showReturnDateTime && (
          <DateTimeSplit
            dateLabel={returnDateLabel}
            dateName="return_date"
            dateValue={returnDate}
            onDateChange={setReturnDate}
            timeName="return_time"
            timeValue={returnTime}
            onTimeChange={setReturnTime}
            minDate={pickupDate}
          />
        )}

        <div className="col-span-1 md:col-span-2 lg:col-span-1 lg:w-[150px] lg:min-w-[150px] lg:max-w-[150px]">
          <SearchSubmitButton loading={loading} />
        </div>
      </div>
    </form>
  );
}
