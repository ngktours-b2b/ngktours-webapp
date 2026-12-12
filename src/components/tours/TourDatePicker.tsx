"use client";

import { DatePicker } from "@/components/ui/DatePicker";

type Props = {
  id?: string;
  value: string;
  onChange: (iso: string) => void;
  availableDates?: string[];
  closedDates?: string[];
  /** When true, only availableDates are selectable (engine-backed calendars). */
  restrictToAvailableDates?: boolean;
  onVisibleMonthChange?: (monthKey: string) => void;
  placeholder?: string;
  hint?: string;
};

/** Tour details sidebar date picker — same calendar UI as homepage search. */
export function TourDatePicker({
  id,
  value,
  onChange,
  availableDates = [],
  closedDates = [],
  restrictToAvailableDates = false,
  onVisibleMonthChange,
  placeholder = "Start Date",
  hint,
}: Props) {
  const resolvedHint =
    hint ??
    (availableDates.length > 0 || restrictToAvailableDates
      ? "Only dates when this tour operates are selectable."
      : undefined);

  return (
    <DatePicker
      id={id}
      variant="sidebar"
      value={value}
      onChange={onChange}
      availableDates={availableDates}
      closedDates={closedDates}
      restrictToAvailableDates={restrictToAvailableDates}
      onVisibleMonthChange={onVisibleMonthChange}
      placeholder={placeholder}
      hint={resolvedHint}
    />
  );
}
