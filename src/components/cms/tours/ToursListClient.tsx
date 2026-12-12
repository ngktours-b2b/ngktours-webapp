"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import {
  importMockToursAsDraftsAction,
  setCmsTourStatusAction,
  type TourStatusActionResult,
} from "@/app/cmsadmin/dashboard/content/tours/actions";
import { CmsRowActionsMenu } from "@/components/cms/CmsRowActionsMenu";
import { MaterialIcon } from "@/components/ui/MaterialIcon";
import type { MockTourImportReport } from "@/lib/cms/mock-tour-seed";
import {
  TOUR_PUBLICATION_STATUSES,
  type CmsTourListItem,
  type TourPublicationStatus,
} from "@/types/cms-tours";

type Props = {
  initialTours: CmsTourListItem[];
  migrationPending: boolean;
  initialStatusFilter?: TourPublicationStatus | "all";
};

const STATUS_BADGE_STYLES: Record<TourPublicationStatus, string> = {
  draft: "bg-amber-50 text-amber-800 border border-amber-200",
  published: "bg-emerald-50 text-emerald-700 border border-emerald-200",
  archived: "bg-slate-100 text-slate-600 border border-slate-200",
};

export function ToursListClient({
  initialTours,
  migrationPending,
  initialStatusFilter = "all",
}: Props) {
  const router = useRouter();
  const [statusOverrides, setStatusOverrides] = useState<
    Record<string, { status: TourPublicationStatus; publishedAt: string | null }>
  >({});
  const tours = useMemo(
    () =>
      initialTours.map((item) => {
        const override = statusOverrides[item.id];
        return override
          ? {
              ...item,
              status: override.status,
              publishedAt: override.publishedAt ?? item.publishedAt,
            }
          : item;
      }),
    [initialTours, statusOverrides],
  );
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<TourPublicationStatus | "all">(
    initialStatusFilter,
  );
  const [feedback, setFeedback] = useState<TourStatusActionResult | null>(null);
  const [importReport, setImportReport] = useState<MockTourImportReport | null>(null);
  const [isPending, startTransition] = useTransition();

  const handleImportMockTours = () => {
    const confirmed = window.confirm(
      "Import the existing storefront mock tours into CMS as Draft records? Existing tours with matching slugs will be skipped, and nothing will be published automatically.",
    );
    if (!confirmed) return;

    startTransition(async () => {
      setFeedback(null);
      const result = await importMockToursAsDraftsAction();
      setImportReport(result);
      if (result.importedCount > 0 || result.variationsImported > 0) {
        router.refresh();
      }
    });
  };

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return tours.filter((tour) => {
      if (statusFilter !== "all" && tour.status !== statusFilter) return false;
      if (!term) return true;
      return (
        tour.title.toLowerCase().includes(term) ||
        tour.slug.toLowerCase().includes(term) ||
        (tour.destinationName ?? "").toLowerCase().includes(term)
      );
    });
  }, [tours, search, statusFilter]);

  const changeStatus = (tour: CmsTourListItem, nextStatus: TourPublicationStatus) => {
    if (nextStatus === "archived") {
      const confirmed = window.confirm(
        `Archive tour “${tour.title}”? Archived tours are hidden from public storefront queries.`,
      );
      if (!confirmed) return;
    }

    startTransition(async () => {
      const result = await setCmsTourStatusAction({ id: tour.id, status: nextStatus });
      setFeedback(result);
      if (result.ok && result.status) {
        const nextStatus = result.status;
        setStatusOverrides((current) => ({
          ...current,
          [tour.id]: {
            status: nextStatus,
            publishedAt: result.publishedAt ?? tour.publishedAt,
          },
        }));
      }
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Tours</h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-500">
            Manage tour content, itineraries, master-data associations, R2 galleries, SEO,
            and English/Spanish translations. One stable tour record is shared across all
            languages.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={isPending || migrationPending}
            onClick={handleImportMockTours}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <MaterialIcon name="download" className="!text-[18px]" />
            Import Mock Tours (Drafts)
          </button>
          <Link
            href="/cmsadmin/dashboard/content/tours/new"
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-3.5 py-2 text-sm font-medium text-white hover:bg-blue-700"
          >
            <MaterialIcon name="add" className="!text-[18px]" />
            Create Tour
          </Link>
        </div>
      </div>

      {importReport ? (
        <div
          className={`rounded-xl border px-4 py-3 text-sm ${
            importReport.ok
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : "border-rose-200 bg-rose-50 text-rose-900"
          }`}
        >
          <p className="font-medium">
            {importReport.message || importReport.error}
          </p>
          {importReport.ok ? (
            <p className="mt-1 text-xs opacity-90">
              Mapped: {importReport.mappedDestinations} destinations,{" "}
              {importReport.mappedCategories} categories,{" "}
              {importReport.mappedTourTypes} tour types,{" "}
              {importReport.mappedFeatures} inclusions/exclusions. Reloading list
              if new drafts were added.
            </p>
          ) : null}
          {importReport.errors.length > 0 ? (
            <ul className="mt-2 list-disc pl-5 text-xs">
              {importReport.errors.map((err, i) => (
                <li key={i}>{err}</li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}

      {migrationPending ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Phase 3 Tour Content tables or RPCs are not applied yet. Run the latest{" "}
          <code>database-ngk-patch.sql</code> in the Supabase SQL Editor to enable live tour
          persistence.
        </div>
      ) : null}

      {feedback?.message || feedback?.error ? (
        <div
          className={`rounded-xl border px-4 py-3 text-sm ${
            feedback.ok
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : "border-rose-200 bg-rose-50 text-rose-900"
          }`}
        >
          {feedback.message || feedback.error}
        </div>
      ) : null}

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-4 py-3">
          <div className="flex flex-wrap items-center gap-2">
            {(["all", ...TOUR_PUBLICATION_STATUSES] as const).map((status) => {
              const selected = statusFilter === status;
              return (
                <button
                  key={status}
                  type="button"
                  onClick={() => setStatusFilter(status)}
                  className={`rounded-lg px-2.5 py-1.5 text-xs font-medium capitalize transition ${
                    selected
                      ? "bg-slate-900 text-white"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  {status}
                </button>
              );
            })}
          </div>
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search by title or slug..."
            aria-label="Search tours"
            className="w-full max-w-xs rounded-lg border border-slate-200 px-3 py-1.5 text-sm"
          />
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3 font-semibold">Tour</th>
                <th className="px-4 py-3 font-semibold">Destination</th>
                <th className="px-4 py-3 font-semibold">Category / Type</th>
                <th className="px-4 py-3 font-semibold">Languages</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-slate-500">
                    {tours.length === 0
                      ? "No tours created yet. Click “Create Tour” to add your first tour."
                      : "No tours match your search or status filter."}
                  </td>
                </tr>
              ) : (
                filtered.map((tour) => {
                  const hasEs =
                    typeof tour.translations.es?.title === "string" &&
                    tour.translations.es.title.trim().length > 0;
                  return (
                    <tr key={tour.id} className="border-t border-slate-100">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <div className="flex h-10 w-14 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-slate-100">
                            {tour.primaryImageUrl ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={tour.primaryImageUrl}
                                alt={tour.title}
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <MaterialIcon
                                name="image"
                                className="!text-[18px] text-slate-400"
                              />
                            )}
                          </div>
                          <div>
                            <Link
                              href={`/cmsadmin/dashboard/content/tours/${tour.id}`}
                              className="font-medium text-slate-900 hover:text-blue-600"
                            >
                              {tour.title}
                            </Link>
                            <div className="font-mono text-xs text-slate-400">
                              {tour.slug}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {tour.destinationName ?? "—"}
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        <div>{tour.categoryName ?? "—"}</div>
                        <div className="text-xs text-slate-400">
                          {tour.tourTypeName ?? "—"}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1">
                          <span className="rounded bg-slate-900 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-white">
                            EN
                          </span>
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                              hasEs
                                ? "bg-emerald-50 text-emerald-700"
                                : "bg-slate-100 text-slate-400"
                            }`}
                          >
                            ES
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex rounded-md px-2 py-0.5 text-xs font-semibold capitalize ${STATUS_BADGE_STYLES[tour.status]}`}
                        >
                          {tour.status}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Link
                            href={`/cmsadmin/dashboard/content/tours/${tour.id}`}
                            className="rounded-md border border-slate-200 px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            Edit
                          </Link>
                          <CmsRowActionsMenu
                            ariaLabel={`More actions for ${tour.title}`}
                            items={[
                              {
                                id: "pricing-availability",
                                label: "Pricing & Availability",
                                icon: "calendar_month",
                                href: `/cmsadmin/dashboard/content/tours/${tour.id}/pricing-availability`,
                              },
                              tour.status !== "published"
                                ? {
                                    id: "publish",
                                    label: "Publish",
                                    icon: "publish",
                                    disabled: isPending,
                                    onSelect: () =>
                                      changeStatus(tour, "published"),
                                  }
                                : {
                                    id: "unpublish",
                                    label: "Unpublish",
                                    icon: "unpublished",
                                    disabled: isPending,
                                    onSelect: () => changeStatus(tour, "draft"),
                                  },
                              ...(tour.status !== "archived"
                                ? [
                                    {
                                      id: "archive",
                                      label: "Archive",
                                      icon: "archive",
                                      disabled: isPending,
                                      onSelect: () =>
                                        changeStatus(tour, "archived"),
                                    },
                                  ]
                                : []),
                            ]}
                          />
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
