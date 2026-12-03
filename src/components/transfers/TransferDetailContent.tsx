"use client";

import Image from "next/image";
import { useState } from "react";
import { MaterialIcon } from "@/components/ui/MaterialIcon";
import { TransferBookingSidebar } from "@/components/transfers/TransferBookingSidebar";
import { TourMasonryGallery } from "@/components/tours/TourMasonryGallery";
import { formatLongDate } from "@/lib/transfers/search-url";
import type { TransferVehicle } from "@/types/transfers";

type Props = {
  vehicle: TransferVehicle;
  initialPickup?: string;
  initialDropoff?: string;
  initialDate?: string;
  initialTime?: string;
  initialPassengers?: number;
};

export function TransferDetailContent({
  vehicle,
  initialPickup = "",
  initialDropoff = "",
  initialDate = "",
  initialTime = "10:00",
  initialPassengers = 2,
}: Props) {
  const [pickup, setPickup] = useState(initialPickup || `${vehicle.location} Airport`);
  const [dropoff, setDropoff] = useState(initialDropoff || `${vehicle.location} City Center`);
  const [date, setDate] = useState(initialDate);
  const [time, setTime] = useState(initialTime);
  const [passengers, setPassengers] = useState(
    Math.min(Math.max(1, initialPassengers), vehicle.passengers),
  );

  const gallery = vehicle.gallery?.length ? vehicle.gallery : [vehicle.image];

  return (
    <>
      <TourMasonryGallery images={gallery} title={vehicle.title} />

      <div className="td-layout">
        <div className="td-main">
          <header className="td-header-card mb-6">
            <span className="td-type-pill">{vehicle.serviceClass} · {vehicle.carType}</span>
            <div className="td-star-row mt-2" aria-label={`Rating ${vehicle.rating}`}>
              {Array.from({ length: 5 }, (_, i) => (
                <MaterialIcon
                  key={i}
                  name="star"
                  filled={i < Math.round(vehicle.rating)}
                  className={`!text-[18px] ${
                    i < Math.round(vehicle.rating) ? "text-yellow-500" : "text-slate-300"
                  }`}
                />
              ))}
              <span className="text-sm text-slate-600 ml-1">{vehicle.rating.toFixed(1)}</span>
            </div>
            <h1 className="td-title">{vehicle.title}</h1>
            <div className="td-meta">
              <span>
                <MaterialIcon name="location_on" className="!text-[16px]" />
                {vehicle.location}
              </span>
              <span className="td-meta-pill">{vehicle.brand}</span>
              <span className="td-meta-pill">{vehicle.year}</span>
            </div>
          </header>

          <section className="td-about td-card mb-4">
            <h3>About this transfer</h3>
            <p>{vehicle.description}</p>
          </section>

          <section className="td-card mb-4">
            <h2>Vehicle specs</h2>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 mt-3">
              {[
                { icon: "airline_seat_recline_normal", label: "Passengers", value: String(vehicle.passengers) },
                { icon: "luggage", label: "Bags", value: String(vehicle.baggage) },
                { icon: "sensor_door", label: "Doors", value: String(vehicle.doors) },
                { icon: "settings", label: "Transmission", value: vehicle.transmission },
                { icon: "local_gas_station", label: "Fuel", value: vehicle.fuelType },
                {
                  icon: "hourglass_top",
                  label: "Wait time",
                  value: `${vehicle.waitTimeMinutes ?? 30} min`,
                },
              ].map((item) => (
                <div key={item.label} className="rounded-xl border border-slate-200 p-3">
                  <MaterialIcon name={item.icon} className="!text-[20px] text-primary mb-1" />
                  <div className="text-[11px] uppercase tracking-wide text-slate-500">{item.label}</div>
                  <div className="font-semibold text-sm">{item.value}</div>
                </div>
              ))}
            </div>
          </section>

          <section className="td-card mb-4">
            <h2>Your route</h2>
            <div className="flex gap-3 items-start mt-3">
              <Image
                src={vehicle.image}
                alt=""
                width={88}
                height={88}
                className="rounded-xl object-contain bg-slate-50 border border-slate-100"
              />
              <div className="text-sm space-y-2">
                <p className="flex items-start gap-2">
                  <MaterialIcon name="trip_origin" className="!text-[18px] text-primary" />
                  <span>
                    <strong>Pick-up:</strong> {pickup || "—"}
                  </span>
                </p>
                <p className="flex items-start gap-2">
                  <MaterialIcon name="location_on" className="!text-[18px] text-primary" />
                  <span>
                    <strong>Drop-off:</strong> {dropoff || "—"}
                  </span>
                </p>
                <p className="flex items-start gap-2">
                  <MaterialIcon name="schedule" className="!text-[18px] text-primary" />
                  <span>
                    <strong>When:</strong> {date ? formatLongDate(date) : "Select date"}
                    {time ? ` · ${time}` : ""}
                  </span>
                </p>
                {vehicle.rideTimeMinutes ? (
                  <p className="text-slate-500">
                    Estimated ride time ~{vehicle.rideTimeMinutes} minutes
                  </p>
                ) : null}
              </div>
            </div>
          </section>

          <section className="td-card mb-4">
            <div className="td-incl-grid">
              <div>
                <h3>Inclusions</h3>
                <ul className="td-list">
                  {vehicle.inclusions.map((item) => (
                    <li key={item}>
                      <MaterialIcon name="check_circle" className="!text-[16px] text-emerald-600" />
                      {item}
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <h3>Exclusions</h3>
                <ul className="td-list">
                  {vehicle.exclusions.map((item) => (
                    <li key={item}>
                      <MaterialIcon name="cancel" className="!text-[16px] text-rose-500" />
                      {item}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </section>

          <section className="td-card mb-4">
            <h2>Cancellation policy</h2>
            <p className="text-sm text-slate-600 mt-2">{vehicle.cancellationPolicy}</p>
          </section>
        </div>

        <TransferBookingSidebar
          vehicle={vehicle}
          pickup={pickup}
          dropoff={dropoff}
          date={date}
          time={time}
          passengers={passengers}
          onMetaChange={(patch) => {
            if (patch.pickup != null) setPickup(patch.pickup);
            if (patch.dropoff != null) setDropoff(patch.dropoff);
            if (patch.date != null) setDate(patch.date);
            if (patch.time != null) setTime(patch.time);
            if (patch.passengers != null) setPassengers(patch.passengers);
          }}
        />
      </div>
    </>
  );
}
