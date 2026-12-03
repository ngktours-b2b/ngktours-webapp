"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { MaterialIcon } from "@/components/ui/MaterialIcon";
import { useTransfersBookingStore } from "@/lib/transfers/booking-store";
import { transferBookingHref, transferDetailHref } from "@/lib/transfers/paths";
import { formatMoney } from "@/lib/transfers/pricing";
import { createTransferBookingSession } from "@/services/transfers/booking";
import type { TransferVehicle } from "@/types/transfers";

type Props = {
  vehicle: TransferVehicle;
  pickup?: string;
  dropoff?: string;
  date?: string;
  time?: string;
  passengers?: number;
};

export function TransferResultCard({
  vehicle,
  pickup = "",
  dropoff = "",
  date = "",
  time = "10:00",
  passengers = 2,
}: Props) {
  const router = useRouter();
  const { setSession } = useTransfersBookingStore();
  const [pending, startTransition] = useTransition();
  const [bookError, setBookError] = useState<string | null>(null);

  const pickupLabel = pickup || `${vehicle.location} Airport`;
  const dropoffLabel = dropoff || `${vehicle.location} City`;

  const qs = new URLSearchParams();
  if (pickup) qs.set("pickup", pickup);
  if (dropoff) qs.set("dropoff", dropoff);
  if (date) qs.set("date", date);
  if (time) qs.set("time", time);
  if (passengers) qs.set("passengers", String(passengers));
  const detailHref = transferDetailHref(vehicle.slug, qs.toString() || undefined);

  const onBookNow = () => {
    setBookError(null);
    if (!date) {
      setBookError("Select a pick-up date to book");
      return;
    }
    startTransition(async () => {
      try {
        const session = await createTransferBookingSession({
          vehicleSlugOrId: vehicle.slug,
          pickup: pickupLabel,
          dropoff: dropoffLabel,
          date,
          time,
          passengers: Math.min(passengers, vehicle.passengers),
        });
        setSession(session);
        router.push(transferBookingHref(session.id));
      } catch (e) {
        setBookError(e instanceof Error ? e.message : "Could not start booking");
      }
    });
  };

  return (
    <article className="tf-card">
      <div className="tf-card-main">
        <div className="tf-card-media">
          <span className="tf-card-badge">{vehicle.serviceClass}</span>
          <Link href={detailHref} className="absolute inset-0 block">
            <Image
              src={vehicle.image}
              alt={vehicle.title}
              fill
              sizes="(max-width:767px) 100vw, 280px"
              className="object-contain p-3"
            />
          </Link>
        </div>

        <div className="tf-card-body">
          <h3 className="tf-card-title">
            <Link href={detailHref}>{vehicle.title}</Link>
          </h3>
          <p className="text-xs text-slate-500 mb-1">
            {vehicle.brand} {vehicle.model} · {vehicle.year} · {vehicle.location}
          </p>

          <div className="tf-card-specs">
            <span>
              <MaterialIcon name="person" className="!text-[16px]" />
              {vehicle.passengers} Passengers
            </span>
            <span>
              <MaterialIcon name="luggage" className="!text-[16px]" />
              {vehicle.baggage} Bags
            </span>
            <span>
              <MaterialIcon name="sensor_door" className="!text-[16px]" />
              {vehicle.doors} Doors
            </span>
            <span>
              <MaterialIcon name="settings" className="!text-[16px]" />
              {vehicle.transmission}
            </span>
            <span>
              <MaterialIcon name="ac_unit" className="!text-[16px]" />
              Air Conditioning
            </span>
          </div>

          <div className="tf-card-chips">
            {vehicle.refundable ? (
              <span className="tf-chip">
                <MaterialIcon name="event_available" className="!text-[14px]" />
                Free cancellation ({vehicle.freeCancellationHours ?? 4}h)
              </span>
            ) : (
              <span className="tf-chip warn">Non-refundable</span>
            )}
          </div>

          <div className="tf-card-meta">
            {vehicle.rideTimeMinutes ? (
              <span>
                <MaterialIcon name="directions_car" className="!text-[14px]" />
                Ride time: ~{vehicle.rideTimeMinutes} minutes
              </span>
            ) : null}
            {vehicle.waitTimeMinutes ? (
              <span>
                <MaterialIcon name="hourglass_top" className="!text-[14px]" />
                Wait time: {vehicle.waitTimeMinutes} minutes Included
              </span>
            ) : null}
          </div>

          <div className="tf-card-foot">
            <div>
              <p className="tf-card-price-label">Total Price</p>
              <p className="tf-card-price">{formatMoney(vehicle.currency, vehicle.price)}</p>
            </div>
            <div className="tf-card-actions">
              <Link href={detailHref} className="btn btn-secondary">
                Details
              </Link>
              <button type="button" className="btn" disabled={pending} onClick={onBookNow}>
                <MaterialIcon name="shopping_cart" className="!text-[18px]" />
                {pending ? "Starting…" : "Book Now"}
              </button>
            </div>
          </div>
          {bookError ? <p className="field-error mt-2">{bookError}</p> : null}
        </div>
      </div>

      <div className="tf-card-strip">
        <span className="tf-card-strip-loc">
          <MaterialIcon name="location_on" className="!text-[14px]" />
          Pick-up: {pickupLabel}
        </span>
        <span className="tf-card-strip-loc">
          <MaterialIcon name="location_on" className="!text-[14px]" />
          Drop-off: {dropoffLabel}
        </span>
      </div>
    </article>
  );
}
