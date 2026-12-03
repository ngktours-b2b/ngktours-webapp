"use client";

import { useMemo, useState } from "react";
import { TransferFilters } from "@/components/transfers/TransferFilters";
import { TransferResultCard } from "@/components/transfers/TransferResultCard";
import { TransferSearchForm } from "@/components/transfers/TransferSearchForm";
import { filterTransfers } from "@/lib/transfers/catalog-query";
import type { TransferSearchParams } from "@/types/transfers";

type Props = {
  initialParams: TransferSearchParams;
};

export function TransfersSearchClient({ initialParams }: Props) {
  const [params, setParams] = useState(initialParams);
  const list = useMemo(() => filterTransfers(params), [params]);

  // Re-sync the search fields when the server-provided params change (adjusted during render).
  const syncKey = [
    initialParams.pickup,
    initialParams.dropoff,
    initialParams.date,
    initialParams.time,
    initialParams.passengers,
  ].join("|");
  const [syncedKey, setSyncedKey] = useState(syncKey);
  if (syncKey !== syncedKey) {
    setSyncedKey(syncKey);
    setParams((prev) => ({
      ...prev,
      pickup: initialParams.pickup,
      dropoff: initialParams.dropoff,
      date: initialParams.date,
      time: initialParams.time,
      passengers: initialParams.passengers,
    }));
  }

  return (
    <div className="transfers-search">
      <div className="container">
        <div className="card overflow-visible bg-white border border-gray-200 rounded-2xl p-5 mb-6">
          <TransferSearchForm
            initialPickup={initialParams.pickup}
            initialDropoff={initialParams.dropoff}
            initialDate={initialParams.date}
            initialTime={initialParams.time}
            initialPassengers={initialParams.passengers}
          />
        </div>

        <div className="grid grid-cols-12 gap-6">
          <div className="col-span-12 md:col-span-3">
            <TransferFilters
              params={params}
              onChange={(patch) => setParams((p) => ({ ...p, ...patch }))}
            />
          </div>
          <div className="col-span-12 md:col-span-9">
            <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-2 mb-4">
              <div>
                <h2 className="text-base sm:text-lg font-bold text-gray-900">
                  {list.length} {list.length === 1 ? "transfer" : "transfers"} found
                </h2>
                {(params.pickup || params.dropoff) && (
                  <p className="text-sm text-slate-500">
                    {params.pickup || "Any pickup"} → {params.dropoff || "Any drop-off"}
                    {params.date ? ` · ${params.date}` : ""}
                    {params.time ? ` · ${params.time}` : ""}
                  </p>
                )}
              </div>
            </div>
            <div className="space-y-3">
              {list.map((vehicle) => (
                <TransferResultCard
                  key={vehicle.id}
                  vehicle={vehicle}
                  pickup={params.pickup}
                  dropoff={params.dropoff}
                  date={params.date}
                  time={params.time}
                  passengers={params.passengers}
                />
              ))}
              {!list.length ? (
                <p className="text-center text-slate-500 py-12">No transfers match your filters.</p>
              ) : null}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
