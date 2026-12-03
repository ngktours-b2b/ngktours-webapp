"use client";

import {
  startTransition,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { MaterialIcon } from "@/components/ui/MaterialIcon";
import { toDisplayDate } from "@/lib/tours/search-url";

type RangeVariant = "search" | "field";
type Selecting = "start" | "end";

type Props = {
  start: string;
  end: string;
  onChange: (next: { start: string; end: string }) => void;
  startLabel?: string;
  endLabel?: string;
  startPlaceholder?: string;
  endPlaceholder?: string;
  startName?: string;
  endName?: string;
  min?: string;
  variant?: RangeVariant;
  /** Optional leading icon node for field variant segments */
  icon?: ReactNode;
};

const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];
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

function parseIso(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  if (!y || !m || !d) return null;
  return new Date(y, m - 1, d);
}

function monthKey(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function resolveMonth(start: string, end: string, min?: string, today?: string | null) {
  for (const iso of [start, end, min, today || ""]) {
    if (!iso) continue;
    const parsed = parseIso(iso);
    if (parsed) return startOfMonth(parsed);
  }
  return startOfMonth(PLACEHOLDER_MONTH);
}

export function DateRangePicker({
  start,
  end,
  onChange,
  startLabel = "Check-in",
  endLabel = "Check-out",
  startPlaceholder = "Select date",
  endPlaceholder = "Select date",
  startName,
  endName,
  min,
  variant = "search",
  icon,
}: Props) {
  const autoId = useId();
  const rootRef = useRef<HTMLDivElement>(null);

  // Wall-clock "today" must not be read during prerender/SSR render.
  const [today, setToday] = useState<string | null>(null);
  useEffect(() => {
    startTransition(() => {
      setToday(toIso(new Date()));
    });
  }, []);

  const minDate = min || today || "";

  const [open, setOpen] = useState(false);
  const [selecting, setSelecting] = useState<Selecting>("start");
  const [hover, setHover] = useState<string | null>(null);
  const [month, setMonth] = useState(() => resolveMonth(start, end, min, null));

  const initialMonthKey = useMemo(
    () => monthKey(resolveMonth(start, end, min, today)),
    [start, end, min, today],
  );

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

  // Re-seed the visible month when the picker opens and clear hover when it closes.
  // Handled during render on open/close transitions instead of in an effect.
  const [wasOpen, setWasOpen] = useState(false);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      const [y, m] = initialMonthKey.split("-").map(Number);
      setMonth(new Date(y, (m || 1) - 1, 1));
      setSelecting(!start || (start && end) ? "start" : "end");
    } else {
      setHover(null);
    }
  }

  const openAt = (which: Selecting) => {
    setSelecting(which === "end" && !start ? "start" : which);
    setOpen(true);
  };

  const previewEnd = selecting === "end" && start && hover && hover > start ? hover : null;
  const rangeEnd = end || previewEnd || "";

  const cells = useMemo(() => {
    const first = startOfMonth(month);
    const startPad = first.getDay();
    const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
    const out: { iso: string; day: number; inMonth: boolean; disabled: boolean }[] = [];

    for (let i = 0; i < startPad; i++) {
      out.push({ iso: "", day: 0, inMonth: false, disabled: true });
    }

    for (let day = 1; day <= daysInMonth; day++) {
      const iso = toIso(new Date(month.getFullYear(), month.getMonth(), day));
      out.push({ iso, day, inMonth: true, disabled: Boolean(minDate) && iso < minDate });
    }

    while (out.length % 7 !== 0) {
      out.push({ iso: "", day: 0, inMonth: false, disabled: true });
    }
    return out;
  }, [month, minDate]);

  const pick = (iso: string) => {
    if (selecting === "start" || !start) {
      const nextEnd = end && end >= iso ? end : "";
      onChange({ start: iso, end: nextEnd });
      setSelecting("end");
      setHover(null);
      return;
    }

    if (iso < start) {
      onChange({ start: iso, end: "" });
      setSelecting("end");
      setHover(null);
      return;
    }

    onChange({ start, end: iso });
    setSelecting("start");
    setHover(null);
    setOpen(false);
  };

  const monthLabel = month.toLocaleDateString("en-US", { month: "long", year: "numeric" });
  const startDisplay = start ? toDisplayDate(start) : startPlaceholder;
  const endDisplay = end ? toDisplayDate(end) : endPlaceholder;
  const stepHint =
    selecting === "start"
      ? `Select ${startLabel.toLowerCase()} date`
      : `Select ${endLabel.toLowerCase()} date`;

  const popover = open ? (
    <div className="ui-datepicker-pop ui-daterange-pop" role="dialog" aria-label={`${startLabel} and ${endLabel}`}>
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

      <div className="ui-daterange-steps" aria-hidden>
        <span className={selecting === "start" ? "is-active" : start ? "is-done" : ""}>{startLabel}</span>
        <MaterialIcon name="arrow_forward" className="!text-[16px]" />
        <span className={selecting === "end" ? "is-active" : end ? "is-done" : ""}>{endLabel}</span>
      </div>

      <div className="ui-datepicker-week">
        {WEEKDAYS.map((d) => (
          <span key={d}>{d}</span>
        ))}
      </div>

      <div className="ui-datepicker-grid">
        {cells.map((cell, i) => {
          if (!cell.inMonth) {
            return <span key={`pad-${i}`} className="ui-datepicker-day is-pad" />;
          }

          const isStart = cell.iso === start;
          const isEnd = cell.iso === end || cell.iso === previewEnd;
          const inRange = Boolean(start && rangeEnd && cell.iso > start && cell.iso < rangeEnd);
          const isToday = Boolean(today) && cell.iso === today;

          return (
            <button
              key={cell.iso}
              type="button"
              disabled={cell.disabled}
              className={[
                "ui-datepicker-day",
                isStart || (isEnd && end) || (isEnd && previewEnd) ? "is-selected" : "",
                isStart ? "is-range-start" : "",
                isEnd ? "is-range-end" : "",
                inRange ? "is-in-range" : "",
                isToday ? "is-today" : "",
              ]
                .filter(Boolean)
                .join(" ")}
              onMouseEnter={() => setHover(cell.iso)}
              onMouseLeave={() => setHover(null)}
              onClick={() => pick(cell.iso)}
            >
              {cell.day}
            </button>
          );
        })}
      </div>

      <p className="ui-datepicker-hint">{stepHint}</p>
    </div>
  ) : null;

  if (variant === "field") {
    return (
      <div className={`ui-datepicker ui-daterange field-box field-box-split min-w-0${open ? " is-open" : ""}`} ref={rootRef}>
        {startName ? <input type="hidden" name={startName} value={start} readOnly /> : null}
        {endName ? <input type="hidden" name={endName} value={end} readOnly /> : null}

        <button
          type="button"
          id={`${autoId}-start`}
          className={`field-box-segment ui-daterange-seg${selecting === "start" && open ? " is-picking" : ""}`}
          aria-haspopup="dialog"
          aria-expanded={open && selecting === "start"}
          onClick={() => openAt("start")}
        >
          <span className="field-box-icon text-[#a3a3a3]">{icon}</span>
          <span className="field-box-content">
            <span className="field-box-label">{startLabel}</span>
            <span className={`ui-datepicker-trigger-field${start ? "" : " is-placeholder"}`}>{startDisplay}</span>
          </span>
        </button>

        <div className="field-box-divider" aria-hidden>
          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <line x1="5" y1="12" x2="19" y2="12" />
            <polyline points="12 5 19 12 12 19" />
          </svg>
        </div>

        <button
          type="button"
          id={`${autoId}-end`}
          className={`field-box-segment pl-9 ui-daterange-seg${selecting === "end" && open ? " is-picking" : ""}`}
          aria-haspopup="dialog"
          aria-expanded={open && selecting === "end"}
          onClick={() => openAt("end")}
        >
          <span className="field-box-icon !left-1 text-[#a3a3a3]">{icon}</span>
          <span className="field-box-content">
            <span className="field-box-label">{endLabel}</span>
            <span className={`ui-datepicker-trigger-field${end ? "" : " is-placeholder"}`}>{endDisplay}</span>
          </span>
        </button>

        {popover}
      </div>
    );
  }

  return (
    <div className={`ui-datepicker ui-daterange ui-daterange-search${open ? " is-open" : ""}`} ref={rootRef}>
      {startName ? <input type="hidden" name={startName} value={start} readOnly /> : null}
      {endName ? <input type="hidden" name={endName} value={end} readOnly /> : null}

      <div className="ui-daterange-search-grid">
        <button
          type="button"
          id={`${autoId}-start`}
          className={`ui-datepicker-trigger-search${selecting === "start" && open ? " is-picking" : ""}`}
          aria-haspopup="dialog"
          aria-expanded={open && selecting === "start"}
          onClick={() => openAt("start")}
        >
          <MaterialIcon name="calendar_month" className="ui-datepicker-icon !text-[20px]" />
          <span className="ui-datepicker-copy">
            <span className="ui-datepicker-label">{startLabel}</span>
            <span className={`ui-datepicker-value${start ? "" : " is-placeholder"}`}>{startDisplay}</span>
          </span>
        </button>

        <button
          type="button"
          id={`${autoId}-end`}
          className={`ui-datepicker-trigger-search${selecting === "end" && open ? " is-picking" : ""}`}
          aria-haspopup="dialog"
          aria-expanded={open && selecting === "end"}
          onClick={() => openAt("end")}
        >
          <MaterialIcon name="calendar_month" className="ui-datepicker-icon !text-[20px]" />
          <span className="ui-datepicker-copy">
            <span className="ui-datepicker-label">{endLabel}</span>
            <span className={`ui-datepicker-value${end ? "" : " is-placeholder"}`}>{endDisplay}</span>
          </span>
        </button>
      </div>

      {popover}
    </div>
  );
}
