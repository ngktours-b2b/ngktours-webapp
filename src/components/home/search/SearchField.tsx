"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { MaterialIcon } from "@/components/ui/MaterialIcon";

type SearchFieldProps = {
  label: string;
  valueText: string;
  placeholder?: string;
  icon?: string;
  iconNode?: ReactNode;
  open?: boolean;
  onToggle?: () => void;
  chevron?: boolean;
  className?: string;
  children?: ReactNode;
};

/** Dump-parity search trigger: h-67, white, #d8dce3 border, blue open state */
export function SearchField({
  label,
  valueText,
  placeholder,
  icon,
  iconNode,
  open = false,
  onToggle,
  chevron = true,
  className = "",
  children,
}: SearchFieldProps) {
  const showValue = Boolean(valueText);
  return (
    <div className={`relative min-w-0 ${className}`}>
      <button
        type="button"
        className={`relative flex items-center h-[67px] w-full pl-11 pr-4 cursor-pointer bg-white border transition-colors duration-200 ${
          open
            ? "border-[#1570ef] border-b-0 rounded-t-lg"
            : "border-[#d8dce3] rounded-lg hover:bg-[#f2f4f7] hover:border-[#98a2b3]"
        }`}
        onClick={onToggle}
        aria-expanded={open}
      >
        {iconNode ? (
          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[#475467]">{iconNode}</span>
        ) : icon ? (
          <MaterialIcon
            name={icon}
            className="absolute left-3 top-1/2 -translate-y-1/2 !text-[20px] text-[#475467]"
          />
        ) : null}
        <div className="flex-1 min-w-0 text-start">
          <div className="text-[11px] font-medium text-[#667085] leading-none mb-0.5">{label}</div>
          {showValue ? (
            <div className="text-[14px] font-medium text-[#344054] leading-tight truncate">{valueText}</div>
          ) : (
            <div className="text-[14px] font-medium text-[#98a2b3] leading-tight truncate">
              {placeholder}
            </div>
          )}
        </div>
        {chevron && (
          <MaterialIcon
            name="expand_more"
            className={`!text-[20px] text-[#667085] ml-2 flex-shrink-0 transition-transform duration-200 ${
              open ? "rotate-180" : ""
            }`}
          />
        )}
      </button>
      {open && children}
    </div>
  );
}

type SearchDropdownProps = {
  children: ReactNode;
  onClose: () => void;
  className?: string;
};

export function SearchDropdown({ children, onClose, className = "" }: SearchDropdownProps) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  return (
    <div
      ref={ref}
      className={`absolute left-0 right-0 z-[100] min-w-0 bg-white border border-t-0 border-[#1570ef] rounded-b-lg shadow-xl overflow-x-clip overflow-y-visible ${className}`}
    >
      {children}
    </div>
  );
}

type SelectOption = { value: string; label: string };

export function SearchSelectField({
  label,
  icon,
  value,
  options,
  placeholder,
}: {
  label: string;
  icon: string;
  value: string;
  options: SelectOption[];
  placeholder: string;
  onChange?: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState(value);
  const current = options.find((o) => o.value === selected);

  return (
    <SearchField
      label={label}
      icon={icon}
      open={open}
      onToggle={() => setOpen((v) => !v)}
      valueText={current && selected ? current.label : ""}
      placeholder={placeholder}
    >
      <SearchDropdown onClose={() => setOpen(false)}>
        <div className="py-1 max-h-60 overflow-y-auto">
          {options.map((opt) => (
            <button
              key={opt.value}
              type="button"
              className={`w-full flex items-center gap-2 px-3 py-2.5 text-sm text-start hover:bg-slate-50 transition-colors ${
                selected === opt.value ? "text-[var(--color-primary)]" : "text-slate-700"
              }`}
              onClick={() => {
                setSelected(opt.value);
                setOpen(false);
              }}
            >
              <span className="flex-1 truncate">{opt.label}</span>
              {selected === opt.value && (
                <MaterialIcon name="check_circle" className="!text-[18px] text-[var(--color-primary)] ml-auto" />
              )}
            </button>
          ))}
        </div>
      </SearchDropdown>
    </SearchField>
  );
}
