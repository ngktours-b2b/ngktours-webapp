"use client";

import { DatePicker } from "@/components/ui/DatePicker";

type Props = {
  id?: string;
  value: string;
  onChange: (iso: string) => void;
  availableDates?: string[];
  placeholder?: string;
};

/** Tour details sidebar date picker — same calendar UI as homepage search. */
export function TourDatePicker({
  id,
  value,
  onChange,
  availableDates = [],
  placeholder = "Start Date",
}: Props) {
  return (
    <DatePicker
      id={id}
      variant="sidebar"
      value={value}
      onChange={onChange}
      availableDates={availableDates}
      placeholder={placeholder}
      hint={
        availableDates.length > 0
          ? "Only departure dates for this tour are selectable."
          : undefined
      }
    />
  );
}
