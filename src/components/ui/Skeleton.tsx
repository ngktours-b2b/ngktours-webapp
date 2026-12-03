import type { CSSProperties, ReactNode } from "react";

type Rounded = "none" | "sm" | "md" | "lg" | "xl" | "2xl" | "full";

const ROUNDED_CLASS: Record<Rounded, string> = {
  none: "rounded-none",
  sm: "rounded-sm",
  md: "rounded-md",
  lg: "rounded-lg",
  xl: "rounded-xl",
  "2xl": "rounded-2xl",
  full: "rounded-full",
};

type SkeletonProps = {
  className?: string;
  style?: CSSProperties;
  rounded?: Rounded;
  onDark?: boolean;
};

export function Skeleton({
  className = "",
  style,
  rounded = "lg",
  onDark = false,
}: SkeletonProps) {
  return (
    <span
      aria-hidden="true"
      style={style}
      className={`ngk-skeleton ${ROUNDED_CLASS[rounded]} ${onDark ? "ngk-skeleton--on-dark" : ""} ${className}`.trim()}
    />
  );
}

type SkeletonTextProps = {
  lines?: number;
  widths?: string[];
  className?: string;
  lineClassName?: string;
  onDark?: boolean;
};

const DEFAULT_WIDTHS = ["100%", "92%", "76%", "84%", "62%"];

export function SkeletonText({
  lines = 3,
  widths = DEFAULT_WIDTHS,
  className = "",
  lineClassName = "h-3.5",
  onDark = false,
}: SkeletonTextProps) {
  return (
    <div aria-hidden="true" className={`flex flex-col gap-2.5 ${className}`.trim()}>
      {Array.from({ length: lines }).map((_, idx) => (
        <Skeleton
          key={idx}
          rounded="md"
          onDark={onDark}
          className={lineClassName}
          style={{ width: widths[idx % widths.length] }}
        />
      ))}
    </div>
  );
}

type SkeletonRegionProps = {
  label: string;
  className?: string;
  children: ReactNode;
};

export function SkeletonRegion({ label, className = "", children }: SkeletonRegionProps) {
  return (
    <div role="status" aria-busy="true" aria-live="polite" className={className}>
      <span className="sr-only">{label}</span>
      {children}
    </div>
  );
}
