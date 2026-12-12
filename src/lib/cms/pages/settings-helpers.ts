import type { CmsPageSectionSettings } from "@/types/cms-pages";

export function asRecord(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  return raw as Record<string, unknown>;
}

export function readString(
  raw: Record<string, unknown>,
  key: string,
  fallback = "",
  max = 200,
): string {
  const value = raw[key];
  if (typeof value !== "string") return fallback;
  return value.trim().slice(0, max);
}

export function readBoolean(
  raw: Record<string, unknown>,
  key: string,
  fallback = false,
): boolean {
  const value = raw[key];
  return typeof value === "boolean" ? value : fallback;
}

export function readInt(
  raw: Record<string, unknown>,
  key: string,
  fallback: number,
  min: number,
  max: number,
): number {
  const value = raw[key];
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(n)));
}

export function readEnum<T extends string>(
  raw: Record<string, unknown>,
  key: string,
  allowed: readonly T[],
  fallback: T,
): T {
  const value = raw[key];
  if (typeof value === "string" && (allowed as readonly string[]).includes(value)) {
    return value as T;
  }
  return fallback;
}

export function readStringArray(
  raw: Record<string, unknown>,
  key: string,
  maxItems = 50,
): string[] {
  const value = raw[key];
  if (!Array.isArray(value)) return [];
  return value
    .filter((item): item is string => typeof item === "string")
    .map((item) => item.trim())
    .filter(Boolean)
    .slice(0, maxItems);
}

export function basicTitleSettings(
  raw: unknown,
  defaults: { title: string; subtitle?: string },
): { ok: true; settings: CmsPageSectionSettings } {
  const record = asRecord(raw);
  return {
    ok: true,
    settings: {
      title: readString(record, "title", defaults.title, 120),
      subtitle: readString(record, "subtitle", defaults.subtitle ?? "", 240),
    },
  };
}
