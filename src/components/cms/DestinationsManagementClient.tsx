"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import {
  createCmsDestinationAction,
  deleteCmsDestinationAction,
  updateCmsDestinationAction,
  type DestinationActionState,
} from "@/app/cmsadmin/dashboard/content/destinations/actions";
import { LanguageTabs } from "@/components/cms/LanguageTabs";
import { MediaPicker, type MediaPickerSelection } from "@/components/cms/MediaPicker";
import { CountryFlag } from "@/components/ui/CountryFlag";
import { CountrySelect } from "@/components/ui/CountrySelect";
import { MaterialIcon } from "@/components/ui/MaterialIcon";
import {
  buildDestinationTree,
  filterDestinationTree,
  flattenDestinationTree,
  type DestinationServiceCounts,
  type DestinationTreeNode,
} from "@/lib/cms/destination-hierarchy";
import { DESTINATION_TRANSLATION_REGISTRY } from "@/lib/cms/tours-master-validation";
import {
  getCountryByCode,
  resolveCountryCode,
} from "@/lib/global-items/countries/helpers";
import { setTranslationField } from "@/lib/i18n/translations";
import type { PublicGlobalCountry } from "@/types/global-items";
import type { PublicLanguage } from "@/types/locales";
import type { CmsDestination } from "@/types/media";
import {
  DESTINATION_TYPES,
  DESTINATION_TYPE_LABELS,
  type DestinationType,
} from "@/types/tours-master";
import type { TranslationMap } from "@/types/translations";

type Props = {
  initialDestinations: CmsDestination[];
  tourCountsByDestination: Record<string, DestinationServiceCounts>;
  toursCountUnavailable?: boolean;
  countries: PublicGlobalCountry[];
  languages: PublicLanguage[];
  canManage: boolean;
  migrationPending: boolean;
};

type Draft = {
  name: string;
  slug: string;
  countryCode: string;
  parentId: string;
  destinationType: DestinationType;
  translations: TranslationMap;
  coverMediaAssetId: string | null;
  coverMediaLabel: string | null;
  isActive: boolean;
  sortOrder: string;
};

const TYPE_BADGE_CLASS: Record<DestinationType, string> = {
  country: "bg-indigo-50 text-indigo-700 border-indigo-200",
  region: "bg-sky-50 text-sky-700 border-sky-200",
  city: "bg-emerald-50 text-emerald-700 border-emerald-200",
  area: "bg-amber-50 text-amber-700 border-amber-200",
};

const emptyDraft = (): Draft => ({
  name: "",
  slug: "",
  countryCode: "",
  parentId: "",
  destinationType: "city",
  translations: {},
  coverMediaAssetId: null,
  coverMediaLabel: null,
  isActive: true,
  sortOrder: "100",
});

function toDraft(destination: CmsDestination): Draft {
  return {
    name: destination.name,
    slug: destination.slug,
    countryCode: destination.countryCode,
    parentId: destination.parentId ?? "",
    destinationType: destination.destinationType ?? "city",
    translations: destination.translations ?? {},
    coverMediaAssetId: destination.coverMediaAssetId ?? null,
    coverMediaLabel: destination.coverMediaAssetId ? "Selected media asset" : null,
    isActive: destination.isActive,
    sortOrder: String(destination.sortOrder),
  };
}

function collectExpandableIds(nodes: readonly DestinationTreeNode[]): string[] {
  const ids: string[] = [];
  const visit = (node: DestinationTreeNode) => {
    if (node.children.length > 0) {
      ids.push(node.destination.id);
      for (const child of node.children) {
        visit(child);
      }
    }
  };
  for (const root of nodes) {
    visit(root);
  }
  return ids;
}

export function DestinationsManagementClient({
  initialDestinations,
  tourCountsByDestination,
  toursCountUnavailable = false,
  countries,
  languages,
  canManage,
  migrationPending,
}: Props) {
  const [destinations, setDestinations] = useState(initialDestinations);
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [mediaPickerOpen, setMediaPickerOpen] = useState(false);
  const [feedback, setFeedback] = useState<DestinationActionState | null>(null);
  const [isPending, startTransition] = useTransition();

  const treeRoots = useMemo(() => buildDestinationTree(destinations), [destinations]);
  const allExpandableIds = useMemo(() => collectExpandableIds(treeRoots), [treeRoots]);

  const [expandedIds, setExpandedIds] = useState<Set<string>>(
    () => new Set(collectExpandableIds(buildDestinationTree(initialDestinations))),
  );

  const { nodes: filteredRoots, autoExpandedIds } = useMemo(
    () => filterDestinationTree(treeRoots, search),
    [treeRoots, search],
  );

  const effectiveExpandedIds = useMemo(() => {
    if (!search.trim()) return expandedIds;
    const merged = new Set(expandedIds);
    for (const id of autoExpandedIds) {
      merged.add(id);
    }
    return merged;
  }, [expandedIds, autoExpandedIds, search]);

  const visibleRows = useMemo(
    () => flattenDestinationTree(filteredRoots, effectiveExpandedIds),
    [filteredRoots, effectiveExpandedIds],
  );

  // Hierarchical parent selector options (excluding self and own descendants while editing)
  const parentSelectOptions = useMemo(() => {
    const blocked = new Set<string>();
    if (editingId) {
      blocked.add(editingId);
      const collectBlocked = (nodes: readonly DestinationTreeNode[]) => {
        for (const node of nodes) {
          if (blocked.has(node.destination.id)) {
            const markSubtree = (n: DestinationTreeNode) => {
              blocked.add(n.destination.id);
              for (const c of n.children) markSubtree(c);
            };
            markSubtree(node);
          } else {
            collectBlocked(node.children);
          }
        }
      };
      collectBlocked(treeRoots);
    }

    const options: Array<{ id: string; label: string }> = [];
    const visit = (node: DestinationTreeNode) => {
      if (!blocked.has(node.destination.id)) {
        const indent = node.depth > 0 ? `${"— ".repeat(node.depth)}` : "";
        const typeLabel =
          DESTINATION_TYPE_LABELS[node.destination.destinationType ?? "city"];
        options.push({
          id: node.destination.id,
          label: `${indent}${node.destination.name} (${typeLabel})`,
        });
      }
      for (const child of node.children) {
        visit(child);
      }
    };
    for (const root of treeRoots) {
      visit(root);
    }
    return options;
  }, [treeRoots, editingId]);

  // For non-country destinations (region/city/area), restrict Country dropdown to countries
  // that already exist as a Country destination (plus the currently selected value if editing).
  const availableCountries = useMemo(() => {
    if (draft.destinationType === "country") {
      return countries;
    }

    const addedCountryCodes = new Set<string>();
    for (const dest of destinations) {
      if ((dest.destinationType ?? "city") === "country" && dest.countryCode) {
        const resolved = resolveCountryCode(dest.countryCode, countries);
        if (resolved) addedCountryCodes.add(resolved.toUpperCase());
      }
    }

    if (draft.countryCode) {
      const currentResolved = resolveCountryCode(draft.countryCode, countries);
      if (currentResolved) addedCountryCodes.add(currentResolved.toUpperCase());
    }

    return countries.filter((c) => addedCountryCodes.has(c.codeAlpha2.toUpperCase()));
  }, [draft.destinationType, draft.countryCode, destinations, countries]);

  useEffect(() => {
    if (!modalOpen || mediaPickerOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !isPending) {
        setModalOpen(false);
        setModalError(null);
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [modalOpen, mediaPickerOpen, isPending]);

  const closeModal = () => {
    if (isPending) return;
    setModalOpen(false);
    setModalError(null);
    setEditingId(null);
    setDraft(emptyDraft());
  };

  const openCreateModal = () => {
    setEditingId(null);
    setDraft(emptyDraft());
    setModalError(null);
    setFeedback(null);
    setModalOpen(true);
  };

  const openEditModal = (destination: CmsDestination) => {
    setEditingId(destination.id);
    setDraft(toDraft(destination));
    setModalError(null);
    setFeedback(null);
    setModalOpen(true);
  };

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const expandAll = () => setExpandedIds(new Set(allExpandableIds));
  const collapseAll = () => setExpandedIds(new Set());

  const handleMediaSelect = (selection: MediaPickerSelection) => {
    if (selection.mode === "single") {
      setDraft((current) => ({
        ...current,
        coverMediaAssetId: selection.media?.id ?? null,
        coverMediaLabel: selection.media?.originalFilename ?? null,
      }));
    }
    setMediaPickerOpen(false);
  };

  const submit = () => {
    if (!canManage) return;
    setModalError(null);

    const payload = {
      name: draft.name,
      slug: draft.slug,
      countryCode: draft.countryCode,
      parentId: draft.parentId || null,
      destinationType: draft.destinationType,
      translations: draft.translations,
      coverMediaAssetId: draft.coverMediaAssetId,
      isActive: draft.isActive,
      sortOrder: Number.parseInt(draft.sortOrder, 10) || 100,
    };

    startTransition(async () => {
      if (editingId) {
        const result = await updateCmsDestinationAction({ id: editingId, ...payload });
        if (result.ok && result.destination) {
          setDestinations((prev) =>
            prev.map((item) => (item.id === editingId ? result.destination! : item)),
          );
          if (result.destination.parentId) {
            setExpandedIds((prev) => new Set(prev).add(result.destination!.parentId!));
          }
          setFeedback(result);
          setModalOpen(false);
          setEditingId(null);
          setDraft(emptyDraft());
          return;
        }
        setModalError(result.error ?? "Unable to update destination.");
        return;
      }

      const result = await createCmsDestinationAction(payload);
      if (result.ok && result.destination) {
        setDestinations((prev) => [...prev, result.destination!]);
        if (result.destination.parentId) {
          setExpandedIds((prev) => new Set(prev).add(result.destination!.parentId!));
        }
        setFeedback(result);
        setModalOpen(false);
        setDraft(emptyDraft());
        return;
      }
      setModalError(result.error ?? "Unable to create destination.");
    });
  };

  const remove = (destination: CmsDestination) => {
    if (!canManage) return;
    const confirmed = window.confirm(
      `Delete destination “${destination.name}”? Media linked to it will keep their slug metadata.`,
    );
    if (!confirmed) return;

    startTransition(async () => {
      const result = await deleteCmsDestinationAction({ id: destination.id });
      setFeedback(result);
      if (result.ok) {
        setDestinations((prev) => prev.filter((item) => item.id !== destination.id));
        if (editingId === destination.id) {
          setModalOpen(false);
          setEditingId(null);
          setDraft(emptyDraft());
        }
      }
    });
  };

  const renderTourCountCell = (destinationId: string, hasChildren: boolean) => {
    if (toursCountUnavailable) {
      return (
        <span className="text-xs text-slate-400" title="Tours table unavailable">
          —
        </span>
      );
    }

    const counts = tourCountsByDestination[destinationId];
    const publishedTotal = counts?.published.total ?? 0;
    const publishedDirect = counts?.published.direct ?? 0;
    const draftTotal = counts?.draft.total ?? 0;

    const titleParts: string[] = [
      `Published tours: ${publishedTotal}`,
    ];
    if (hasChildren && publishedDirect > 0) {
      titleParts.push(
        `Includes ${publishedDirect} directly linked to this parent without a child destination`,
      );
    }
    if (draftTotal > 0) {
      titleParts.push(`Draft tours: ${draftTotal}`);
    }

    return (
      <div className="inline-flex flex-col items-end" title={titleParts.join(" · ")}>
        <span
          className={`font-semibold tabular-nums ${
            publishedTotal > 0 ? "text-slate-900" : "text-slate-400"
          }`}
        >
          {publishedTotal}
        </span>
        {hasChildren && publishedDirect > 0 ? (
          <span className="text-[10px] text-slate-500">
            ({publishedDirect} direct)
          </span>
        ) : null}
        {draftTotal > 0 ? (
          <span className="text-[10px] font-medium text-amber-700">
            +{draftTotal} draft
          </span>
        ) : null}
      </div>
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Destinations</h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-500">
            Manage hierarchical destinations (Country → Region → City → Area),
            translations, cover media, and connected services. Only Super Admins or
            staff with{" "}
            <code className="rounded bg-slate-100 px-1 text-xs">
              cms.destinations.manage
            </code>{" "}
            can create, update, or delete destinations.
          </p>
        </div>

        {canManage ? (
          <button
            type="button"
            onClick={openCreateModal}
            disabled={isPending}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-blue-700 disabled:opacity-60"
          >
            <MaterialIcon name="add" className="!text-[18px]" />
            Add Destination
          </button>
        ) : null}
      </div>

      {migrationPending ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Destination tables may not be fully available yet. Apply the latest{" "}
          <code>database-ngk-patch.sql</code> in Supabase if this persists.
        </div>
      ) : null}

      {!canManage ? (
        <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600">
          You can view active destinations used by media, but you do not have permission to
          manage destination records.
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
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-sm font-medium text-slate-700">
              {destinations.length} destination{destinations.length === 1 ? "" : "s"}
            </span>
            {allExpandableIds.length > 0 ? (
              <div className="inline-flex items-center gap-1 text-xs">
                <button
                  type="button"
                  onClick={expandAll}
                  className="rounded border border-slate-200 px-2 py-1 font-medium text-slate-600 hover:bg-slate-50"
                >
                  Expand all
                </button>
                <button
                  type="button"
                  onClick={collapseAll}
                  className="rounded border border-slate-200 px-2 py-1 font-medium text-slate-600 hover:bg-slate-50"
                >
                  Collapse all
                </button>
              </div>
            ) : null}
          </div>

          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search destinations..."
            className="w-full max-w-xs rounded-lg border border-slate-200 px-3 py-1.5 text-sm"
            aria-label="Search destinations"
          />
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3 font-semibold">Destination</th>
                <th className="px-4 py-3 font-semibold">Type</th>
                <th
                  className="px-3 py-3 text-right font-semibold"
                  title="Published CMS tours (drafts shown separately when present)"
                >
                  Tours
                </th>
                <th
                  className="px-3 py-3 text-right font-semibold"
                  title="Packages are not yet connected to the database"
                >
                  Packages
                </th>
                <th
                  className="px-3 py-3 text-right font-semibold"
                  title="Transfers are not yet connected to the database"
                >
                  Transfers
                </th>
                <th
                  className="px-3 py-3 text-right font-semibold"
                  title="Hotels are not yet connected to the database"
                >
                  Hotels
                </th>
                <th className="px-4 py-3 font-semibold">Status</th>
                {canManage ? (
                  <th className="px-4 py-3 text-right font-semibold">Actions</th>
                ) : null}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visibleRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={canManage ? 8 : 7}
                    className="px-4 py-10 text-center text-slate-500"
                  >
                    {destinations.length === 0
                      ? "No destinations yet. Click “Add Destination” to create your first country, region, city, or area."
                      : "No destinations match your search."}
                  </td>
                </tr>
              ) : (
                visibleRows.map((node) => {
                  const destination = node.destination;
                  const hasChildren = node.children.length > 0;
                  const isExpanded = effectiveExpandedIds.has(destination.id);
                  const destType: DestinationType = destination.destinationType ?? "city";
                  const resolvedCountryCode = resolveCountryCode(
                    destination.countryCode,
                    countries,
                  );
                  const country = getCountryByCode(countries, resolvedCountryCode);

                  return (
                    <tr key={destination.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <div
                          className="flex items-center gap-2"
                          style={{ paddingInlineStart: `${node.depth * 24}px` }}
                        >
                          {hasChildren ? (
                            <button
                              type="button"
                              onClick={() => toggleExpand(destination.id)}
                              aria-label={
                                isExpanded
                                  ? `Collapse ${destination.name}`
                                  : `Expand ${destination.name}`
                              }
                              aria-expanded={isExpanded}
                              className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded text-slate-500 hover:bg-slate-200/70 hover:text-slate-800"
                            >
                              <MaterialIcon
                                name={isExpanded ? "expand_more" : "chevron_right"}
                                className="!text-[18px]"
                              />
                            </button>
                          ) : (
                            <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center text-slate-300">
                              {node.depth > 0 ? "↳" : ""}
                            </span>
                          )}

                          {country ? (
                            <CountryFlag
                              codeAlpha2={country.codeAlpha2}
                              flagAsset={country.flagAsset}
                              alt={country.name}
                              size="sm"
                            />
                          ) : null}

                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="font-medium text-slate-900">
                                {destination.name}
                              </span>
                              {hasChildren ? (
                                <span className="text-[11px] text-slate-400">
                                  ({node.children.length})
                                </span>
                              ) : null}
                            </div>
                            <div className="font-mono text-[11px] text-slate-400">
                              /{destination.slug}
                            </div>
                          </div>
                        </div>
                      </td>

                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium ${TYPE_BADGE_CLASS[destType]}`}
                        >
                          {DESTINATION_TYPE_LABELS[destType]}
                        </span>
                      </td>

                      <td className="px-3 py-3 text-right">
                        {renderTourCountCell(destination.id, hasChildren)}
                      </td>

                      <td
                        className="px-3 py-3 text-right text-slate-400"
                        title="Packages are not yet connected to the database"
                      >
                        —
                      </td>

                      <td
                        className="px-3 py-3 text-right text-slate-400"
                        title="Transfers are not yet connected to the database"
                      >
                        —
                      </td>

                      <td
                        className="px-3 py-3 text-right text-slate-400"
                        title="Hotels are not yet connected to the database"
                      >
                        —
                      </td>

                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${
                            destination.isActive
                              ? "bg-emerald-50 text-emerald-700"
                              : "bg-slate-100 text-slate-600"
                          }`}
                        >
                          {destination.isActive ? "Active" : "Inactive"}
                        </span>
                      </td>

                      {canManage ? (
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => openEditModal(destination)}
                              disabled={isPending}
                              className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => remove(destination)}
                              disabled={isPending}
                              className="rounded-lg border border-rose-200 px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-50"
                            >
                              Delete
                            </button>
                          </div>
                        </td>
                      ) : null}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <div className="border-t border-slate-100 bg-slate-50/70 px-4 py-2.5 text-[11px] text-slate-500">
          <strong>Tour counts</strong> reflect real database associations (parent totals
          equal the sum of child counts plus any tours directly linked only to the
          parent). Packages, Transfers, and Hotels are not yet connected to the database.
        </div>
      </section>

      {modalOpen && canManage ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="destination-modal-title"
          onClick={closeModal}
        >
          <div
            className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="mb-4 flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <h2
                  id="destination-modal-title"
                  className="text-base font-semibold text-slate-900"
                >
                  {editingId ? "Edit Destination" : "Add Destination"}
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Configure destination hierarchy, translations, country, and cover media.
                </p>
              </div>
              <button
                type="button"
                onClick={closeModal}
                disabled={isPending}
                aria-label="Close destination dialog"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <MaterialIcon name="close" className="!text-[20px]" />
              </button>
            </div>

            {modalError ? (
              <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-900">
                {modalError}
              </div>
            ) : null}

            <div className="space-y-4">
              <LanguageTabs
                languages={languages}
                registry={DESTINATION_TRANSLATION_REGISTRY}
                englishValues={{ name: draft.name }}
                translations={draft.translations}
                disabled={isPending}
                onEnglishChange={(field, value) => {
                  if (field === "name") {
                    setDraft((current) => ({ ...current, name: String(value ?? "") }));
                  }
                }}
                onTranslationChange={(locale, field, value) => {
                  setDraft((current) => ({
                    ...current,
                    translations: setTranslationField(
                      current.translations,
                      locale,
                      field,
                      String(value ?? ""),
                    ),
                  }));
                }}
                renderField={({ field, locale, value, onChange, disabled }) => (
                  <label className="block text-sm">
                    <span className="mb-1 block font-medium text-slate-700">
                      {field.label} ({locale.toUpperCase()})
                    </span>
                    <input
                      value={typeof value === "string" ? value : ""}
                      onChange={(event) => onChange(event.target.value)}
                      className="w-full rounded-lg border border-slate-200 px-3 py-2"
                      maxLength={field.maxLength ?? 120}
                      disabled={disabled}
                      placeholder={
                        locale === "en"
                          ? "e.g. Dubai"
                          : `Fallback: ${draft.name || "English name"}`
                      }
                    />
                  </label>
                )}
              />

              <div className="grid gap-3 md:grid-cols-2">
                <label className="block text-sm">
                  <span className="mb-1 block font-medium text-slate-700">Slug</span>
                  <input
                    value={draft.slug}
                    onChange={(event) =>
                      setDraft((current) => ({ ...current, slug: event.target.value }))
                    }
                    className="w-full rounded-lg border border-slate-200 px-3 py-2"
                    maxLength={80}
                    placeholder="auto from name if empty"
                    disabled={isPending}
                  />
                </label>

                <label className="block text-sm">
                  <span className="mb-1 block font-medium text-slate-700">
                    Destination Type
                  </span>
                  <select
                    value={draft.destinationType}
                    onChange={(event) =>
                      setDraft((current) => ({
                        ...current,
                        destinationType: event.target.value as DestinationType,
                      }))
                    }
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2"
                    disabled={isPending}
                  >
                    {DESTINATION_TYPES.map((type) => (
                      <option key={type} value={type}>
                        {DESTINATION_TYPE_LABELS[type]}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block text-sm">
                  <span className="mb-1 block font-medium text-slate-700">
                    Parent Destination
                  </span>
                  <select
                    value={draft.parentId}
                    onChange={(event) => {
                      const nextParentId = event.target.value;
                      const parentDest = destinations.find((d) => d.id === nextParentId);
                      const parentCountryCode = parentDest?.countryCode
                        ? resolveCountryCode(parentDest.countryCode, countries) ?? parentDest.countryCode
                        : "";
                      setDraft((current) => ({
                        ...current,
                        parentId: nextParentId,
                        countryCode:
                          !current.countryCode && parentCountryCode
                            ? parentCountryCode
                            : current.countryCode,
                      }));
                    }}
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2"
                    disabled={isPending}
                  >
                    <option value="">None (top-level)</option>
                    {parentSelectOptions.map((option) => (
                      <option key={option.id} value={option.id}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </label>

                <div className="block text-sm">
                  <span className="mb-1 block font-medium text-slate-700">Country</span>
                  <CountrySelect
                    variant="cms"
                    countries={availableCountries}
                    value={draft.countryCode}
                    onChange={(code) =>
                      setDraft((current) => ({
                        ...current,
                        countryCode: code,
                      }))
                    }
                    allowClear
                    clearLabel="No country"
                    placeholder={
                      draft.destinationType === "country"
                        ? "Select country"
                        : availableCountries.length === 0
                          ? "Add a country destination first"
                          : "Select added country"
                    }
                    disabled={isPending}
                  />
                </div>

                <label className="block text-sm">
                  <span className="mb-1 block font-medium text-slate-700">
                    Sort order
                  </span>
                  <input
                    type="number"
                    value={draft.sortOrder}
                    onChange={(event) =>
                      setDraft((current) => ({
                        ...current,
                        sortOrder: event.target.value,
                      }))
                    }
                    className="w-full rounded-lg border border-slate-200 px-3 py-2"
                    disabled={isPending}
                  />
                </label>

                <div className="block text-sm">
                  <span className="mb-1 block font-medium text-slate-700">
                    Cover Media
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setMediaPickerOpen(true)}
                      disabled={isPending}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <MaterialIcon name="image" className="!text-[16px]" />
                      {draft.coverMediaAssetId ? "Change image" : "Choose from R2"}
                    </button>
                    {draft.coverMediaAssetId ? (
                      <button
                        type="button"
                        onClick={() =>
                          setDraft((current) => ({
                            ...current,
                            coverMediaAssetId: null,
                            coverMediaLabel: null,
                          }))
                        }
                        disabled={isPending}
                        className="rounded-lg border border-rose-200 px-2.5 py-2 text-xs font-medium text-rose-700 hover:bg-rose-50"
                      >
                        Clear
                      </button>
                    ) : null}
                  </div>
                  {draft.coverMediaLabel ? (
                    <p className="mt-1 truncate text-xs text-slate-500">
                      {draft.coverMediaLabel}
                    </p>
                  ) : null}
                </div>
              </div>

              <label className="inline-flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={draft.isActive}
                  onChange={(event) =>
                    setDraft((current) => ({
                      ...current,
                      isActive: event.target.checked,
                    }))
                  }
                  disabled={isPending}
                />
                Active (publicly readable)
              </label>

              <div className="flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={closeModal}
                  disabled={isPending}
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={submit}
                  disabled={isPending}
                  className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-60"
                >
                  <MaterialIcon
                    name={editingId ? "save" : "add"}
                    className="!text-[18px]"
                  />
                  {editingId ? "Save Changes" : "Save Destination"}
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      <MediaPicker
        open={mediaPickerOpen}
        onClose={() => setMediaPickerOpen(false)}
        onSelect={handleMediaSelect}
        mode="single"
        title="Select destination cover image"
        initialCategory="destinations"
        uploadCategory="destinations"
      />
    </div>
  );
}
