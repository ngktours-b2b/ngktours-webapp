"use client";

import type { TransferCarType, TransferSearchParams } from "@/types/transfers";

const TYPES: TransferCarType[] = ["Sedan", "SUV", "Van", "Luxury", "Economy"];

type Props = {
  params: TransferSearchParams;
  onChange: (patch: Partial<TransferSearchParams>) => void;
};

export function TransferFilters({ params, onChange }: Props) {
  const toggleType = (type: TransferCarType) => {
    const current = params.carTypes ?? [];
    onChange({
      carTypes: current.includes(type) ? current.filter((t) => t !== type) : [...current, type],
    });
  };

  return (
    <aside className="transfers-filters">
      <div className="filter-block">
        <h3>Search Cars</h3>
        <input
          type="text"
          className="input"
          placeholder="Search Cars..."
          value={params.name ?? ""}
          onChange={(e) => onChange({ name: e.target.value || undefined })}
        />
      </div>

      <div className="filter-block">
        <h3>Car Type</h3>
        {TYPES.map((type) => (
          <label key={type} className="flex items-center gap-2 text-sm py-1 cursor-pointer">
            <input
              type="checkbox"
              checked={params.carTypes?.includes(type) ?? false}
              onChange={() => toggleType(type)}
            />
            {type}
          </label>
        ))}
      </div>

      <div className="filter-block">
        <h3>Min passengers</h3>
        <select
          className="select"
          value={params.minPassengers ?? ""}
          onChange={(e) =>
            onChange({
              minPassengers: e.target.value ? Number(e.target.value) : undefined,
            })
          }
        >
          <option value="">Any</option>
          {[2, 4, 5, 6, 7].map((n) => (
            <option key={n} value={n}>
              {n}+
            </option>
          ))}
        </select>
      </div>

      <div className="filter-block">
        <h3>Sort</h3>
        <select
          className="select"
          value={params.sort ?? ""}
          onChange={(e) =>
            onChange({
              sort: (e.target.value || undefined) as TransferSearchParams["sort"],
            })
          }
        >
          <option value="">Recommended</option>
          <option value="price_asc">Price: low to high</option>
          <option value="price_desc">Price: high to low</option>
          <option value="rating_desc">Top rated</option>
          <option value="passengers_desc">Most passengers</option>
        </select>
      </div>
    </aside>
  );
}
