"use client";

import Link from "next/link";
import {
  asRecord,
  readEnum,
  readInt,
  readString,
  readStringArray,
} from "@/lib/cms/pages/settings-helpers";
import type { CmsPageSectionSettings, PageRenderContext } from "@/types/cms-pages";

type Props = {
  settings: CmsPageSectionSettings;
  context: PageRenderContext;
};

export function DestinationCardsSection({ settings, context }: Props) {
  const record = asRecord(settings);
  const title = readString(record, "title", "All Destinations", 120);
  const subtitle = readString(record, "subtitle", "", 240);
  const limit = readInt(record, "limit", 24, 1, 48);
  const layout = readEnum(record, "layout", ["grid", "slider"] as const, "grid");
  const selectedIds = readStringArray(record, "destinationIds", 48);

  const destinations = (context.destinations ?? []).filter((d) => d.isActive);
  const filtered =
    selectedIds.length > 0
      ? destinations.filter((d) => selectedIds.includes(d.id))
      : destinations;
  const items = filtered.slice(0, limit);

  return (
    <section className="fs">
      <div className="container">
        <div className="fs-head">
          <div>
            <h2 className="fs-title">
              <span>{title}</span>
            </h2>
            {subtitle ? <p className="mt-1 text-sm text-slate-600">{subtitle}</p> : null}
          </div>
        </div>

        {items.length === 0 ? (
          <p className="text-sm text-slate-500">
            No destinations available yet. Add active destinations in CMS Content → Destinations.
          </p>
        ) : (
          <div
            className={
              layout === "slider"
                ? "fs-track"
                : "grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
            }
          >
            {items.map((destination) => (
              <Link
                key={destination.id}
                href={`/destinations/${destination.slug}`}
                className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-blue-300 hover:shadow-md"
              >
                <p className="text-xs font-semibold uppercase tracking-wide text-blue-700">
                  {destination.countryCode || "Destination"}
                </p>
                <h3 className="mt-2 text-lg font-semibold text-slate-900">{destination.name}</h3>
                <p className="mt-1 text-sm text-slate-500">View destination page</p>
              </Link>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
