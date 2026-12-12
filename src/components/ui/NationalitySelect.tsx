"use client";

import { CountrySelect, type CountrySelectValueField } from "@/components/ui/CountrySelect";

type Props = {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  placeholder?: string;
  valueField?: CountrySelectValueField;
};

/**
 * @deprecated Prefer `CountrySelect` from `@/components/ui/CountrySelect` directly.
 * Kept as a thin wrapper backed by CMS Global Countries for backward compatibility.
 */
export function NationalitySelect({
  value,
  onChange,
  disabled = false,
  placeholder = "Select nationality",
  valueField = "codeAlpha2",
}: Props) {
  return (
    <CountrySelect
      value={value}
      onChange={(nextValue) => onChange(nextValue)}
      valueField={valueField}
      disabled={disabled}
      placeholder={placeholder}
      searchPlaceholder="Search nationality or code..."
    />
  );
}
