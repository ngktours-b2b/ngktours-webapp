"use client";

import { FormEvent, useState } from "react";
import type { Airport } from "@/data/mock/airports";
import { AirportSuggest } from "./AirportSuggest";
import { DateField } from "./DateField";
import { GuestPicker } from "./GuestPicker";
import { SearchSubmitButton } from "./FieldBox";
import { MaterialIcon } from "@/components/ui/MaterialIcon";
import { DateRangePicker } from "@/components/ui/DateRangePicker";

const tripTypes = [
  { value: "oneway", label: "One way" },
  { value: "round", label: "Round trip" },
  { value: "multicity", label: "Multi-city" },
] as const;

const cabins = [
  { value: "economy", label: "Economy" },
  { value: "premium", label: "Premium Economy" },
  { value: "business", label: "Business" },
  { value: "first", label: "First" },
] as const;

export function FlightSearchPanel() {
  const [tripType, setTripType] = useState<(typeof tripTypes)[number]["value"]>("round");
  const [cabin, setCabin] = useState<(typeof cabins)[number]["value"]>("economy");
  const [cabinOpen, setCabinOpen] = useState(false);
  const [from, setFrom] = useState<Airport | null>(null);
  const [to, setTo] = useState<Airport | null>(null);
  const [depart, setDepart] = useState("");
  const [ret, setRet] = useState("");
  const [guests, setGuests] = useState({ adults: 1, children: 0 });
  const [loading, setLoading] = useState(false);
  const [routes, setRoutes] = useState([{ id: 1, from: null as Airport | null, to: null as Airport | null, date: "" }]);

  const swap = () => {
    setFrom(to);
    setTo(from);
  };

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLoading(true);
    await new Promise((r) => setTimeout(r, 700));
    setLoading(false);
    console.info("Flight search (mock)", { tripType, cabin, from, to, depart, ret, guests, routes });
  };

  return (
    <form className="space-y-4" onSubmit={onSubmit}>
      <div className="flex flex-wrap items-center gap-3">
        <div className="segmented">
          {tripTypes.map((t) => (
            <button
              key={t.value}
              type="button"
              className={`segmented-item ${tripType === t.value ? "is-active" : ""}`}
              onClick={() => {
                setTripType(t.value);
                if (t.value === "oneway") setRet("");
              }}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="relative">
          <button
            type="button"
            className="segmented-item is-active inline-flex gap-1"
            onClick={() => setCabinOpen((v) => !v)}
          >
            {cabins.find((c) => c.value === cabin)?.label}
            <MaterialIcon name="expand_more" className="!text-[18px]" />
          </button>
          {cabinOpen && (
            <div className="absolute left-0 right-0 z-50 bg-white border border-t-0 border-[#1570ef] rounded-b-md shadow-lg py-1 min-w-[200px]">
              {cabins.map((c) => (
                <button
                  key={c.value}
                  type="button"
                  className="w-full flex items-center px-3 py-2 text-sm hover:bg-slate-50"
                  onClick={() => {
                    setCabin(c.value);
                    setCabinOpen(false);
                  }}
                >
                  {c.label}
                  {cabin === c.value && (
                    <MaterialIcon name="check_circle" className="text-[18px] text-[#1570ef] ml-auto" />
                  )}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {tripType !== "multicity" ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 lg:[grid-template-columns:1.2fr_1.2fr_1.6fr_1.1fr_150px] items-start">
          <div className="relative col-span-1 md:col-span-2 lg:col-span-2 grid grid-cols-1 md:grid-cols-2 gap-3 min-w-0">
            <AirportSuggest
              label="From"
              placeholder="Departure City or Airport"
              value={from}
              onChange={setFrom}
              icon="flight_takeoff"
            />
            <AirportSuggest
              label="To"
              placeholder="Arrival City or Airport"
              value={to}
              onChange={setTo}
              icon="flight_land"
            />
            <button
              type="button"
              className="absolute left-1/2 top-1/2 z-10 hidden h-9 w-9 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-[#e4e7ec] bg-white shadow-sm hover:border-[#1570ef] md:inline-flex"
              aria-label="Swap airports"
              onClick={swap}
            >
              <MaterialIcon name="swap_horiz" className="!text-[18px] text-[#475467]" />
            </button>
          </div>
          {tripType === "round" ? (
            <DateRangePicker
              variant="field"
              start={depart}
              end={ret}
              onChange={({ start, end }) => {
                setDepart(start);
                setRet(end);
              }}
              startLabel="Depart"
              endLabel="Return"
              icon={<MaterialIcon name="calendar_month" className="!text-[20px]" />}
            />
          ) : (
            <DateField label="Depart" value={depart} onChange={setDepart} />
          )}
          <GuestPicker adults={guests.adults} childCount={guests.children} onChange={setGuests} />
          <SearchSubmitButton loading={loading} />
        </div>
      ) : (
        <div className="bg-white border border-[#e4e7ec] rounded-2xl p-5 shadow-sm space-y-3">
          {routes.map((route, idx) => (
            <div key={route.id} className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <AirportSuggest
                label={`From ${idx + 1}`}
                placeholder="Departure City or Airport"
                value={route.from}
                onChange={(a) =>
                  setRoutes((rows) => rows.map((r) => (r.id === route.id ? { ...r, from: a } : r)))
                }
              />
              <AirportSuggest
                label={`To ${idx + 1}`}
                placeholder="Arrival City or Airport"
                value={route.to}
                onChange={(a) =>
                  setRoutes((rows) => rows.map((r) => (r.id === route.id ? { ...r, to: a } : r)))
                }
              />
              <DateField
                label="Date"
                value={route.date}
                onChange={(d) =>
                  setRoutes((rows) => rows.map((r) => (r.id === route.id ? { ...r, date: d } : r)))
                }
              />
            </div>
          ))}
          <div className="flex flex-wrap gap-3 items-center justify-between">
            <button
              type="button"
              className="text-sm font-semibold text-[var(--color-primary)]"
              onClick={() =>
                setRoutes((rows) => [...rows, { id: Date.now(), from: null, to: null, date: "" }])
              }
            >
              + Add another flight
            </button>
            <div className="flex gap-3 items-center">
              <div className="w-[200px]">
                <GuestPicker adults={guests.adults} childCount={guests.children} onChange={setGuests} />
              </div>
              <SearchSubmitButton loading={loading} />
            </div>
          </div>
        </div>
      )}
    </form>
  );
}
