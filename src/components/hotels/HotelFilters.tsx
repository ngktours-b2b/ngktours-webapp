"use client";

import { HOTEL_AMENITIES } from "@/data/mock/hotels";
import type { AccommodationType, HotelSearchParams } from "@/types/hotels";

const TYPES: AccommodationType[] = [
  "Hotel",
  "Apartment",
  "Villa",
  "Resort",
  "Guest House",
  "Hostel",
];

type Props = {
  params: HotelSearchParams;
  onChange: (patch: Partial<HotelSearchParams>) => void;
};

export function HotelFilters({ params, onChange }: Props) {
  const toggleStar = (star: number) => {
    const current = params.stars ?? [];
    onChange({
      stars: current.includes(star) ? current.filter((s) => s !== star) : [...current, star],
    });
  };

  const toggleType = (type: AccommodationType) => {
    const current = params.types ?? [];
    onChange({
      types: current.includes(type) ? current.filter((t) => t !== type) : [...current, type],
    });
  };

  const toggleAmenity = (amenity: string) => {
    const current = params.amenities ?? [];
    onChange({
      amenities: current.includes(amenity)
        ? current.filter((a) => a !== amenity)
        : [...current, amenity],
    });
  };

  return (
    <aside className="hotels-filters">
      <div className="filter-block">
        <h3>Hotel Name</h3>
        <input
          type="text"
          className="input"
          placeholder="Type Hotel Name..."
          value={params.name ?? ""}
          onChange={(e) => onChange({ name: e.target.value || undefined })}
        />
      </div>

      <div className="filter-block">
        <h3>Price / night</h3>
        <div className="flex gap-2">
          <input
            type="number"
            className="input"
            placeholder="Min"
            value={params.minPrice ?? ""}
            onChange={(e) =>
              onChange({ minPrice: e.target.value ? Number(e.target.value) : undefined })
            }
          />
          <input
            type="number"
            className="input"
            placeholder="Max"
            value={params.maxPrice ?? ""}
            onChange={(e) =>
              onChange({ maxPrice: e.target.value ? Number(e.target.value) : undefined })
            }
          />
        </div>
      </div>

      <div className="filter-block">
        <h3>Accommodation</h3>
        {TYPES.map((type) => (
          <label key={type} className="flex items-center gap-2 text-sm py-1 cursor-pointer">
            <input
              type="checkbox"
              checked={params.types?.includes(type) ?? false}
              onChange={() => toggleType(type)}
            />
            {type}
          </label>
        ))}
      </div>

      <div className="filter-block">
        <h3>Star Rating</h3>
        {[5, 4, 3, 2, 1].map((star) => (
          <label key={star} className="flex items-center gap-2 text-sm py-1 cursor-pointer">
            <input
              type="checkbox"
              checked={params.stars?.includes(star) ?? false}
              onChange={() => toggleStar(star)}
            />
            {star} Star{star > 1 ? "s" : ""}
          </label>
        ))}
      </div>

      <div className="filter-block">
        <h3>Amenities</h3>
        {HOTEL_AMENITIES.map((amenity) => (
          <label key={amenity} className="flex items-center gap-2 text-sm py-1 cursor-pointer">
            <input
              type="checkbox"
              checked={params.amenities?.includes(amenity) ?? false}
              onChange={() => toggleAmenity(amenity)}
            />
            {amenity}
          </label>
        ))}
      </div>
    </aside>
  );
}
