"use client";

import { DatePicker } from "@/components/ui/DatePicker";

type DateFieldProps = {
  label: string;
  value: string;
  onChange: (value: string) => void;
  min?: string;
  placeholder?: string;
  align?: "start" | "end";
};

export function DateField({
  label,
  value,
  onChange,
  min,
  placeholder = "Select date",
  align = "start",
}: DateFieldProps) {
  return (
    <DatePicker
      variant="search"
      label={label}
      value={value}
      onChange={onChange}
      min={min}
      placeholder={placeholder}
      align={align}
    />
  );
}
