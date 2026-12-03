"use client";

import { useMemo, useState } from "react";
import { HotelFilters } from "@/components/hotels/HotelFilters";
import { HotelResultCard } from "@/components/hotels/HotelResultCard";
import { HotelSearchForm } from "@/components/hotels/HotelSearchForm";
import { filterHotels } from "@/lib/hotels/catalog-query";
import type { HotelSearchParams } from "@/types/hotels";

type Props = {
  initialParams: HotelSearchParams;
};

export function HotelsSearchClient({ initialParams }: Props) {
  const [params, setParams] = useState(initialParams);
  const list = useMemo(() => filterHotels(params), [params]);

  return (
    <div className="hotels-search">
      <div className="container">
        <div className="card overflow-visible bg-white border border-gray-200 rounded-2xl p-5 mb-6">
          <HotelSearchForm
            initialDestination={params.destination}
            initialCheckIn={params.checkIn}
            initialCheckOut={params.checkOut}
            initialAdults={params.adults}
            initialChildren={params.children}
            initialRooms={params.rooms}
            initialNationality={params.nationality}
          />
        </div>

        <div className="grid grid-cols-12 gap-6">
          <div className="col-span-12 md:col-span-3">
            <HotelFilters
              params={params}
              onChange={(patch) => setParams((p) => ({ ...p, ...patch }))}
            />
          </div>
          <div className="col-span-12 md:col-span-9">
            <h2 className="text-base sm:text-lg font-bold text-gray-900 mb-4">
              {list.length} stay{list.length === 1 ? "" : "s"} found
              {params.destination ? ` in ${params.destination}` : ""}
            </h2>
            <div className="space-y-3">
              {list.map((hotel) => (
                <HotelResultCard
                  key={hotel.id}
                  hotel={hotel}
                  checkIn={params.checkIn}
                  checkOut={params.checkOut}
                  adults={params.adults}
                  childrenCount={params.children}
                  rooms={params.rooms}
                  nationality={params.nationality}
                />
              ))}
              {!list.length ? (
                <p className="text-center text-slate-500 py-12">No hotels match your filters.</p>
              ) : null}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
