"use client";

import { useMemo, useState } from "react";
import { MaterialIcon } from "@/components/ui/MaterialIcon";
import { FILTER_EXCLUSIONS, FILTER_INCLUSIONS } from "@/data/mock/tours/filter-options";
import {
  findServiceField,
  optionLabels,
} from "@/lib/cms/search-filters/storefront";
import type { SearchFilterFieldConfig } from "@/types/search-filters";
import type { TourFiltersState } from "@/types/tours";

type Props = {
  value: TourFiltersState;
  priceBounds: { min: number; max: number };
  activeCount: number;
  onChange: (next: TourFiltersState) => void;
  onClear: () => void;
  /** Hide price range when the viewer cannot see storefront prices. */
  showPriceFilter?: boolean;
  /** True when results come from CMS tours (ratings & pricing engine not wired yet). */
  isCmsCatalog?: boolean;
  /** CMS published results-filter visibility/labels/options (tours/packages). */
  resultsFilters?: SearchFilterFieldConfig[];
};

function FilterSection({
  title,
  icon,
  open,
  onToggle,
  unwired = false,
  children,
}: {
  title: string;
  icon: string;
  open: boolean;
  onToggle: () => void;
  unwired?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div
      className={`ts-filter-block ${unwired ? "mock-unwired" : ""}`}
      title={unwired ? "Mock filter — backend data not wired yet" : undefined}
    >
      <button type="button" className="ts-filter-toggle" onClick={onToggle} aria-expanded={open}>
        <span className="left">
          <MaterialIcon name={icon} className="!text-[18px] text-gray-500" />
          <span>{title}</span>
        </span>
        <MaterialIcon
          name="expand_more"
          className={`!text-[20px] text-gray-400 transition-transform ${open ? "rotate-180" : ""}`}
        />
      </button>
      {open ? <div className="ts-filter-body">{children}</div> : null}
    </div>
  );
}

function CheckRow({
  id,
  label,
  checked,
  onChange,
}: {
  id: string;
  label: string;
  checked: boolean;
  onChange: () => void;
}) {
  return (
    <div className="checkbox-item">
      <div className="checkbox-container">
        <input id={id} type="checkbox" className="checkbox-input" checked={checked} onChange={onChange} />
        <div className="checkbox-custom">
          <span className="material-symbols-outlined text-white text-xs checkbox-icon">check</span>
        </div>
      </div>
      <label htmlFor={id} className="cursor-pointer flex-1 text-sm text-gray-700">
        {label}
      </label>
    </div>
  );
}

export function TourFilters({
  value,
  priceBounds,
  activeCount,
  onChange,
  onClear,
  showPriceFilter = true,
  isCmsCatalog = false,
  resultsFilters,
}: Props) {
  const [open, setOpen] = useState({
    nameSearch: true,
    price: true,
    ratings: true,
    durations: false,
    inclusions: false,
    exclusions: false,
  });

  const showAll = resultsFilters == null;
  const nameSearchField = findServiceField(resultsFilters ?? [], "nameSearch");
  const priceField = findServiceField(resultsFilters ?? [], "price");
  const ratingsField = findServiceField(resultsFilters ?? [], "ratings");
  const durationsField = findServiceField(resultsFilters ?? [], "durations");
  const inclusionsField = findServiceField(resultsFilters ?? [], "inclusions");
  const exclusionsField = findServiceField(resultsFilters ?? [], "exclusions");

  const inclusionOptions = useMemo(() => {
    const fromConfig = optionLabels(inclusionsField)
      .map((option) => option.value)
      .filter(Boolean);
    return fromConfig.length > 0 ? fromConfig : [...FILTER_INCLUSIONS];
  }, [inclusionsField]);

  const exclusionOptions = useMemo(() => {
    const fromConfig = optionLabels(exclusionsField)
      .map((option) => option.value)
      .filter(Boolean);
    return fromConfig.length > 0 ? fromConfig : [...FILTER_EXCLUSIONS];
  }, [exclusionsField]);

  const toggle = (key: keyof typeof open) => setOpen((s) => ({ ...s, [key]: !s[key] }));

  const toggleMulti = (key: "ratings" | "durations" | "inclusions" | "exclusions", item: number | string) => {
    const list = value[key] as Array<number | string>;
    const exists = list.includes(item as never);
    const next = exists ? list.filter((x) => x !== item) : [...list, item];
    onChange({ ...value, [key]: next });
  };

  return (
    <aside className="ts-filters">
      <div className="ts-filters-head">
        <h2>
          <MaterialIcon name="tune" className="!text-[18px] text-gray-500" />
          Filters ({activeCount})
        </h2>
        <button type="button" className="ts-clear" onClick={onClear}>
          Clear
        </button>
      </div>

      {showAll || nameSearchField ? (
        <FilterSection
          title={nameSearchField?.label.en || "Search by Name"}
          icon="search"
          open={open.nameSearch}
          onToggle={() => toggle("nameSearch")}
        >
          <input
            type="text"
            className="input w-full"
            placeholder="Type Tour Name..."
            value={value.nameSearch}
            onChange={(e) => onChange({ ...value, nameSearch: e.target.value })}
          />
        </FilterSection>
      ) : null}

      {showPriceFilter && (showAll || priceField) ? (
        <FilterSection
          title={priceField?.label.en || "Price Range"}
          icon="payments"
          open={open.price}
          onToggle={() => toggle("price")}
          unwired={isCmsCatalog}
        >
          <div className="flex items-center gap-2 text-sm text-slate-600">
            <input
              type="number"
              min={priceBounds.min}
              max={priceBounds.max}
              className="input w-full"
              value={value.minPrice}
              onChange={(e) => onChange({ ...value, minPrice: Number(e.target.value) || 0 })}
            />
            <span>–</span>
            <input
              type="number"
              min={priceBounds.min}
              max={priceBounds.max}
              className="input w-full"
              value={value.maxPrice}
              onChange={(e) => onChange({ ...value, maxPrice: Number(e.target.value) || priceBounds.max })}
            />
          </div>
        </FilterSection>
      ) : null}

      {showAll || ratingsField ? (
        <FilterSection
          title={ratingsField?.label.en || "Star Rating"}
          icon="star"
          open={open.ratings}
          onToggle={() => toggle("ratings")}
          unwired={isCmsCatalog}
        >
          {[5, 4, 3, 2, 1].map((r) => (
            <CheckRow
              key={r}
              id={`rating-${r}`}
              label={`${r} star${r === 1 ? "" : "s"} & up`}
              checked={value.ratings.includes(r)}
              onChange={() => toggleMulti("ratings", r)}
            />
          ))}
        </FilterSection>
      ) : null}

      {showAll || durationsField ? (
        <FilterSection
          title={durationsField?.label.en || "Duration"}
          icon="schedule"
          open={open.durations}
          onToggle={() => toggle("durations")}
        >
          {[1, 2, 3, 4, 5, 6, 7].map((d) => (
            <CheckRow
              key={d}
              id={`duration-${d}`}
              label={`${d} day${d === 1 ? "" : "s"}`}
              checked={value.durations.includes(d)}
              onChange={() => toggleMulti("durations", d)}
            />
          ))}
        </FilterSection>
      ) : null}

      {showAll || inclusionsField ? (
        <FilterSection
          title={inclusionsField?.label.en || "Inclusions"}
          icon="check_circle"
          open={open.inclusions}
          onToggle={() => toggle("inclusions")}
        >
          {inclusionOptions.map((inc) => (
            <CheckRow
              key={inc}
              id={`inc-${inc}`}
              label={inc}
              checked={value.inclusions.includes(inc)}
              onChange={() => toggleMulti("inclusions", inc)}
            />
          ))}
        </FilterSection>
      ) : null}

      {showAll || exclusionsField ? (
        <FilterSection
          title={exclusionsField?.label.en || "Exclusions"}
          icon="cancel"
          open={open.exclusions}
          onToggle={() => toggle("exclusions")}
        >
          {exclusionOptions.map((exc) => (
            <CheckRow
              key={exc}
              id={`exc-${exc}`}
              label={exc}
              checked={value.exclusions.includes(exc)}
              onChange={() => toggleMulti("exclusions", exc)}
            />
          ))}
        </FilterSection>
      ) : null}
    </aside>
  );
}
