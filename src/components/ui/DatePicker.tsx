"use client";

import { startTransition, useEffect, useId, useMemo, useRef, useState } from "react";
import { MaterialIcon } from "@/components/ui/MaterialIcon";
import { toDisplayDate } from "@/lib/tours/search-url";

export type DatePickerVariant = "sidebar" | "search" | "field";

type Props = {
  id?: string;
  value: string; // YYYY-MM-DD
  onChange: (iso: string) => void;
  label?: string;
  placeholder?: string;
  /** Minimum selectable date (YYYY-MM-DD). Defaults to today when unrestricted. */
  min?: string;
  /** Allowed dates only (YYYY-MM-DD). When set, overrides free-range min logic. */
  availableDates?: string[];
  /**
   * Explicit closed / non-operating dates (YYYY-MM-DD). Shown disabled with a
   * diagonal closed marker; still not selectable.
   */
  closedDates?: string[];
  /**
   * When true, only `availableDates` are selectable even if that list is empty.
   * Used by engine-backed calendars so closed days cannot be chosen freely.
   */
  restrictToAvailableDates?: boolean;
  /** Fires with `YYYY-MM` when the visible calendar month changes (open/nav). */
  onVisibleMonthChange?: (monthKey: string) => void;
  variant?: DatePickerVariant;
  /** Align popover to the right edge of the trigger */
  align?: "start" | "end";
  hint?: string;
  name?: string;
};

const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];
const EMPTY_DATES: string[] = [];
/** Deterministic fallback so prerender never reads the wall clock. */
const PLACEHOLDER_MONTH = new Date(2000, 0, 1);

function startOfMonth(d: Date) {
  return new Date(d.getFullYear(), d.getMonth(), 1);
}

function addMonths(d: Date, n: number) {
  return new Date(d.getFullYear(), d.getMonth() + n, 1);
}

function toIso(d: Date) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function monthKey(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function parseIso(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  if (!y || !m || !d) return null;
  return new Date(y, m - 1, d);
}

function resolveInitialMonth(
  value: string,
  availableDates: string[],
  min?: string,
  today?: string | null,
) {
  if (value) {
    const parsed = parseIso(value);
    if (parsed) return startOfMonth(parsed);
  }
  if (availableDates[0]) {
    const parsed = parseIso(availableDates[0]);
    if (parsed) return startOfMonth(parsed);
  }
  if (min) {
    const parsed = parseIso(min);
    if (parsed) return startOfMonth(parsed);
  }
  if (today) {
    const parsed = parseIso(today);
    if (parsed) return startOfMonth(parsed);
  }
  return startOfMonth(PLACEHOLDER_MONTH);
}

export function DatePicker({
  id,
  value,
  onChange,
  label,
  placeholder = "Select date",
  min,
  availableDates = EMPTY_DATES,
  closedDates = EMPTY_DATES,
  restrictToAvailableDates = false,
  onVisibleMonthChange,
  variant = "search",
  align = "start",
  hint,
  name,
}: Props) {
  const autoId = useId();
  const inputId = id || autoId;
  const rootRef = useRef<HTMLDivElement>(null);
  const datesKey = availableDates.join("|");
  const closedKey = closedDates.join("|");
  const allowed = useMemo(
    () => new Set(datesKey ? datesKey.split("|") : EMPTY_DATES),
    [datesKey],
  );
  const closed = useMemo(
    () => new Set(closedKey ? closedKey.split("|") : EMPTY_DATES),
    [closedKey],
  );
  const restrict = restrictToAvailableDates || allowed.size > 0;

  // Wall-clock "today" must not be read during prerender/SSR render.
  const [today, setToday] = useState<string | null>(null);
  useEffect(() => {
    startTransition(() => {
      setToday(toIso(new Date()));
    });
  }, []);

  const minDate = min || today || "";

  const initialMonthKey = useMemo(
    () => monthKey(resolveInitialMonth(value, availableDates, min, today)),
    // availableDates identity is stabilized via EMPTY_DATES / datesKey content
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [value, datesKey, min, today],
  );

  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState(() => resolveInitialMonth(value, availableDates, min, null));
  const wasOpen = useRef(false);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  // Reset visible month only when the popover opens (not while browsing months).
  useEffect(() => {
    if (!open) {
      wasOpen.current = false;
      return;
    }
    if (wasOpen.current) return;
    wasOpen.current = true;
    const [y, m] = initialMonthKey.split("-").map(Number);
    setMonth(new Date(y, (m || 1) - 1, 1));
  }, [open, initialMonthKey]);

  useEffect(() => {
    if (!open || !onVisibleMonthChange) return;
    onVisibleMonthChange(monthKey(month));
  }, [open, month, onVisibleMonthChange]);

  const cells = useMemo(() => {
    const first = startOfMonth(month);
    const startPad = first.getDay();
    const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
    const out: {
      iso: string;
      day: number;
      inMonth: boolean;
      disabled: boolean;
      closed: boolean;
    }[] = [];

    for (let i = 0; i < startPad; i++) {
      out.push({ iso: "", day: 0, inMonth: false, disabled: true, closed: false });
    }

    for (let day = 1; day <= daysInMonth; day++) {
      const iso = toIso(new Date(month.getFullYear(), month.getMonth(), day));
      const disabled = restrict ? !allowed.has(iso) : Boolean(minDate) && iso < minDate;
      out.push({
        iso,
        day,
        inMonth: true,
        disabled,
        closed: closed.has(iso),
      });
    }

    while (out.length % 7 !== 0) {
      out.push({ iso: "", day: 0, inMonth: false, disabled: true, closed: false });
    }
    return out;
  }, [month, restrict, allowed, closed, minDate]);

  const monthLabel = month.toLocaleDateString("en-US", { month: "long", year: "numeric" });
  const display = value ? toDisplayDate(value) : placeholder;

  const popover = open ? (
    <div
      className={`ui-datepicker-pop${align === "end" ? " is-end" : ""}`}
      role="dialog"
      aria-label={label ? `Choose ${label}` : "Choose date"}
    >
      <div className="ui-datepicker-nav">
        <button
          type="button"
          className="ui-datepicker-nav-btn"
          aria-label="Previous month"
          onClick={() => setMonth((m) => addMonths(m, -1))}
        >
          <MaterialIcon name="chevron_left" />
        </button>
        <div className="ui-datepicker-month">{monthLabel}</div>
        <button
          type="button"
          className="ui-datepicker-nav-btn"
          aria-label="Next month"
          onClick={() => setMonth((m) => addMonths(m, 1))}
        >
          <MaterialIcon name="chevron_right" />
        </button>
      </div>

      <div className="ui-datepicker-week">
        {WEEKDAYS.map((d) => (
          <span key={d}>{d}</span>
        ))}
      </div>

      <div className="ui-datepicker-grid">
        {cells.map((cell, i) =>
          !cell.inMonth ? (
            <span key={`pad-${i}`} className="ui-datepicker-day is-pad" />
          ) : (
            <button
              key={cell.iso}
              type="button"
              disabled={cell.disabled}
              aria-label={
                cell.closed
                  ? `${cell.iso}, closed — not available`
                  : undefined
              }
              className={`ui-datepicker-day${cell.iso === value ? " is-selected" : ""}${
                today && cell.iso === today ? " is-today" : ""
              }${cell.closed ? " is-closed" : ""}`}
              onClick={() => {
                onChange(cell.iso);
                setOpen(false);
              }}
            >
              {cell.day}
            </button>
          ),
        )}
      </div>

      {hint ? <p className="ui-datepicker-hint">{hint}</p> : null}
    </div>
  ) : null;

  return (
    <div className={`ui-datepicker${open ? " is-open" : ""}`} ref={rootRef}>
      {name ? <input type="hidden" name={name} value={value} readOnly /> : null}

      {variant === "sidebar" ? (
        <button
          type="button"
          id={inputId}
          className="ui-datepicker-trigger-sidebar"
          aria-haspopup="dialog"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
        >
          <span className={value ? "has-value" : "is-placeholder"}>{display}</span>
          <MaterialIcon name="calendar_month" className="!text-[20px]" />
        </button>
      ) : null}

      {variant === "search" ? (
        <button
          type="button"
          id={inputId}
          className="ui-datepicker-trigger-search"
          aria-haspopup="dialog"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
        >
          <MaterialIcon name="calendar_month" className="ui-datepicker-icon !text-[20px]" />
          <span className="ui-datepicker-copy">
            {label ? <span className="ui-datepicker-label">{label}</span> : null}
            <span className={`ui-datepicker-value${value ? "" : " is-placeholder"}`}>{display}</span>
          </span>
        </button>
      ) : null}

      {variant === "field" ? (
        <button
          type="button"
          id={inputId}
          className={`ui-datepicker-trigger-field${value ? "" : " is-placeholder"}`}
          aria-haspopup="dialog"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
        >
          {display}
        </button>
      ) : null}

      {popover}
    </div>
  );
}
