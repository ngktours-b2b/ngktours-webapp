"use client";

import { MaterialIcon } from "@/components/ui/MaterialIcon";
import type { ReactNode } from "react";

type FieldBoxProps = {
  icon?: string;
  label: string;
  children: ReactNode;
  className?: string;
  onClick?: () => void;
  active?: boolean;
};

export function FieldBox({ icon, label, children, className = "", onClick, active }: FieldBoxProps) {
  const classNames = `field-box ${active ? "border-[var(--color-primary)]" : ""} ${className}`;
  const inner = (
    <>
      {icon ? <MaterialIcon name={icon} className="field-box-icon" /> : null}
      <div className="field-box-content">
        <span className="field-box-label">{label}</span>
        {children}
      </div>
    </>
  );
  if (onClick) {
    return (
      <button type="button" className={classNames} onClick={onClick}>
        {inner}
      </button>
    );
  }
  return <div className={classNames}>{inner}</div>;
}

export function SearchSubmitButton({ label = "Search", loading }: { label?: string; loading?: boolean }) {
  return (
    <button
      type="submit"
      className="btn search-btn w-full h-[60px] sm:h-[67px] !rounded-lg flex items-center justify-center gap-2 p-0 lg:w-[150px] lg:min-w-[150px] lg:max-w-[150px] lg:flex-none shrink-0"
      disabled={loading}
    >
      {loading ? (
        <MaterialIcon name="progress_activity" className="animate-spin !text-[22px]" />
      ) : (
        <svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 22 22" fill="none" aria-hidden>
          <path
            d="M15.4838 15.5099L18.3073 18.3334M17.4925 10.616C17.4925 14.454 14.3916 17.5654 10.5666 17.5654C6.74147 17.5654 3.64062 14.454 3.64062 10.616C3.64062 6.77801 6.74147 3.66669 10.5666 3.66669C14.3916 3.66669 17.4925 6.77801 17.4925 10.616Z"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      )}
      <span>{label}</span>
    </button>
  );
}
