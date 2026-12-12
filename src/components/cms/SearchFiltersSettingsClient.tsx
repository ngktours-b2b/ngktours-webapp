"use client";

import { useMemo, useState, useTransition } from "react";
import {
  publishSearchFilterSettingsAction,
  saveAndPublishSearchFilterSettingsAction,
  saveSearchFilterDraftAction,
  type SearchFiltersActionState,
} from "@/app/cmsadmin/dashboard/settings/search-filters/actions";
import { MaterialIcon } from "@/components/ui/MaterialIcon";
import {
  SEARCH_FILTER_ICON_ALLOWLIST,
  SEARCH_FILTER_SERVICE_KEYS,
} from "@/lib/cms/search-filters/constants";
import {
  canToggleSearchFilterFieldVisibility,
  getSearchFilterFieldMeta,
  getSearchFilterServiceRegistry,
} from "@/lib/cms/search-filters/registry";
import { validateSearchFilterConfig } from "@/lib/cms/search-filters/validate-search-filter-config";
import type {
  SearchFilterConfig,
  SearchFilterFieldConfig,
  SearchFilterOption,
  SearchFilterServiceKey,
} from "@/types/search-filters";

type Props = {
  initialDraftConfig: SearchFilterConfig;
  initialPublishedConfig: SearchFilterConfig;
  initialDraftVersion: number;
  initialDraftUpdatedAt: string | null;
  initialPublishedAt: string | null;
  migrationPending: boolean;
  canManage: boolean;
};

type EditorPane = "hero" | "service";

function Feedback({ state }: { state: SearchFiltersActionState }) {
  if (!state.message && !state.error) return null;
  const ok = Boolean(state.message && !state.error);
  return (
    <div
      className={`rounded-lg border px-3 py-2 text-sm ${
        ok
          ? "border-emerald-200 bg-emerald-50 text-emerald-800"
          : "border-rose-200 bg-rose-50 text-rose-800"
      }`}
      role="status"
    >
      {state.message ?? state.error}
    </div>
  );
}

function moveItem<T>(items: T[], index: number, direction: -1 | 1): T[] {
  const target = index + direction;
  if (target < 0 || target >= items.length) return items;
  const next = [...items];
  const [removed] = next.splice(index, 1);
  next.splice(target, 0, removed);
  return next.map((item, sortIndex) => {
    if (
      item &&
      typeof item === "object" &&
      "sortOrder" in item &&
      typeof (item as { sortOrder: unknown }).sortOrder === "number"
    ) {
      return {
        ...item,
        sortOrder: (sortIndex + 1) * 10,
      };
    }
    return item;
  });
}

function enLabel(label: Record<string, string>): string {
  return label.en ?? "";
}

export function SearchFiltersSettingsClient({
  initialDraftConfig,
  initialPublishedConfig,
  initialDraftVersion,
  initialDraftUpdatedAt,
  initialPublishedAt,
  migrationPending: initialMigrationPending,
  canManage,
}: Props) {
  const [draft, setDraft] = useState(initialDraftConfig);
  const [published, setPublished] = useState(initialPublishedConfig);
  const [draftVersion, setDraftVersion] = useState(initialDraftVersion);
  const [draftUpdatedAt, setDraftUpdatedAt] = useState(initialDraftUpdatedAt);
  const [publishedAt, setPublishedAt] = useState(initialPublishedAt);
  const [migrationPending, setMigrationPending] = useState(
    initialMigrationPending,
  );
  const [pane, setPane] = useState<EditorPane>("hero");
  const [serviceKey, setServiceKey] =
    useState<SearchFilterServiceKey>("tours");
  const [state, setState] = useState<SearchFiltersActionState>({
    ok: false,
    message: null,
    error: null,
  });
  const [isPending, startTransition] = useTransition();

  const localValidation = useMemo(
    () => validateSearchFilterConfig(draft),
    [draft],
  );

  const applyResult = (result: SearchFiltersActionState) => {
    setState(result);
    if (result.draftConfig) setDraft(result.draftConfig);
    if (result.publishedConfig) setPublished(result.publishedConfig);
    if (typeof result.draftVersion === "number") {
      setDraftVersion(result.draftVersion);
    }
    if (result.draftUpdatedAt !== undefined) {
      setDraftUpdatedAt(result.draftUpdatedAt);
    }
    if (result.publishedAt !== undefined) {
      setPublishedAt(result.publishedAt);
    }
    if (typeof result.migrationPending === "boolean") {
      setMigrationPending(result.migrationPending);
    }
  };

  const updateTab = (
    id: SearchFilterServiceKey,
    patch: Partial<(typeof draft.hero.tabs)[number]>,
  ) => {
    setDraft((prev) => ({
      ...prev,
      hero: {
        ...prev.hero,
        tabs: prev.hero.tabs.map((tab) =>
          tab.id === id ? { ...tab, ...patch } : tab,
        ),
      },
    }));
  };

  const updateField = (
    area: "heroFields" | "resultsFilters",
    key: string,
    patch: Partial<SearchFilterFieldConfig>,
  ) => {
    setDraft((prev) => ({
      ...prev,
      services: {
        ...prev.services,
        [serviceKey]: {
          ...prev.services[serviceKey],
          [area]: prev.services[serviceKey][area].map((field) =>
            field.key === key ? { ...field, ...patch } : field,
          ),
        },
      },
    }));
  };

  const updateOptions = (
    area: "heroFields" | "resultsFilters",
    key: string,
    options: SearchFilterOption[],
  ) => {
    updateField(area, key, { options });
  };

  const saveDraft = () => {
    if (!canManage || migrationPending) return;
    startTransition(async () => {
      const result = await saveSearchFilterDraftAction(draft, draftVersion);
      applyResult(result);
    });
  };

  const publish = () => {
    if (!canManage || migrationPending) return;
    startTransition(async () => {
      const result = await saveAndPublishSearchFilterSettingsAction(
        draft,
        draftVersion,
      );
      applyResult(result);
    });
  };

  const publishServerDraftOnly = () => {
    if (!canManage || migrationPending) return;
    startTransition(async () => {
      const result = await publishSearchFilterSettingsAction(draftVersion);
      applyResult(result);
    });
  };

  const serviceConfig = draft.services[serviceKey];
  const registry = getSearchFilterServiceRegistry(serviceKey);
  const enabledTabs = draft.hero.tabs
    .filter((tab) => tab.enabled)
    .slice()
    .sort((a, b) => a.sortOrder - b.sortOrder);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Search Filters</h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-600">
            Configure allowlisted hero tabs and per-service search fields. Live
            preview uses the draft; the storefront reads published settings only.
          </p>
          <p className="mt-2 text-xs text-slate-500">
            Draft version {draftVersion}
            {draftUpdatedAt ? ` · updated ${new Date(draftUpdatedAt).toLocaleString()}` : ""}
            {publishedAt
              ? ` · published ${new Date(publishedAt).toLocaleString()}`
              : " · not published yet"}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={saveDraft}
            disabled={!canManage || isPending || migrationPending || !localValidation.ok}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-60"
          >
            <MaterialIcon name="save" className="text-[18px]" />
            Save Draft
          </button>
          <button
            type="button"
            onClick={publish}
            disabled={!canManage || isPending || migrationPending || !localValidation.ok}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-2 text-sm font-semibold text-white transition hover:bg-blue-700 disabled:opacity-60"
          >
            <MaterialIcon name="publish" className="text-[18px]" />
            Publish
          </button>
        </div>
      </div>

      {migrationPending ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
          Search Filters schema is not available yet. Apply{" "}
          <code className="rounded bg-amber-100 px-1">database-ngk-patch.sql</code>{" "}
          in Supabase, then reload.
        </div>
      ) : null}

      {!localValidation.ok ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900">
          Draft is invalid: {localValidation.error}
        </div>
      ) : null}

      <Feedback state={state} />

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setPane("hero")}
          className={`rounded-lg px-3 py-2 text-sm font-semibold ${
            pane === "hero"
              ? "bg-slate-900 text-white"
              : "bg-slate-100 text-slate-700 hover:bg-slate-200"
          }`}
        >
          Hero tabs
        </button>
        <button
          type="button"
          onClick={() => setPane("service")}
          className={`rounded-lg px-3 py-2 text-sm font-semibold ${
            pane === "service"
              ? "bg-slate-900 text-white"
              : "bg-slate-100 text-slate-700 hover:bg-slate-200"
          }`}
        >
          Service fields
        </button>
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.4fr)_minmax(280px,0.8fr)]">
        <div className="space-y-4">
          {pane === "hero" ? (
            <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <h2 className="text-sm font-semibold text-slate-900">Hero settings</h2>
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <label className="block text-sm">
                  <span className="mb-1 block font-medium text-slate-700">
                    Default tab
                  </span>
                  <select
                    className="w-full rounded-lg border border-slate-300 px-3 py-2"
                    value={draft.hero.defaultTab}
                    disabled={!canManage}
                    onChange={(event) => {
                      const value = event.target.value as SearchFilterServiceKey;
                      setDraft((prev) => ({
                        ...prev,
                        hero: { ...prev.hero, defaultTab: value },
                      }));
                    }}
                  >
                    {SEARCH_FILTER_SERVICE_KEYS.map((key) => (
                      <option key={key} value={key}>
                        {key}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex items-center gap-2 self-end pb-2 text-sm font-medium text-slate-700">
                  <input
                    type="checkbox"
                    checked={draft.hero.showAiTripPlanner}
                    disabled={!canManage}
                    onChange={(event) =>
                      setDraft((prev) => ({
                        ...prev,
                        hero: {
                          ...prev.hero,
                          showAiTripPlanner: event.target.checked,
                        },
                      }))
                    }
                  />
                  Show AI Trip Planner
                </label>
              </div>

              <ul className="mt-4 space-y-3">
                {draft.hero.tabs
                  .slice()
                  .sort((a, b) => a.sortOrder - b.sortOrder)
                  .map((tab, index, sorted) => (
                    <li
                      key={tab.id}
                      className="rounded-lg border border-slate-200 p-3"
                    >
                      <div className="flex flex-wrap items-center gap-3">
                        <label className="inline-flex items-center gap-2 text-sm font-medium text-slate-800">
                          <input
                            type="checkbox"
                            checked={tab.enabled}
                            disabled={!canManage}
                            onChange={(event) =>
                              updateTab(tab.id, {
                                enabled: event.target.checked,
                              })
                            }
                          />
                          <MaterialIcon
                            name={tab.icon}
                            className="text-[18px] text-slate-500"
                          />
                          <span className="capitalize">{tab.id}</span>
                        </label>
                        <div className="ms-auto flex gap-1">
                          <button
                            type="button"
                            aria-label={`Move ${tab.id} up`}
                            disabled={!canManage || index === 0}
                            className="rounded border border-slate-200 p-1 disabled:opacity-40"
                            onClick={() => {
                              const nextTabs = moveItem(
                                draft.hero.tabs
                                  .slice()
                                  .sort((a, b) => a.sortOrder - b.sortOrder),
                                index,
                                -1,
                              );
                              setDraft((prev) => ({
                                ...prev,
                                hero: { ...prev.hero, tabs: nextTabs },
                              }));
                            }}
                          >
                            <MaterialIcon name="arrow_upward" className="text-[16px]" />
                          </button>
                          <button
                            type="button"
                            aria-label={`Move ${tab.id} down`}
                            disabled={!canManage || index === sorted.length - 1}
                            className="rounded border border-slate-200 p-1 disabled:opacity-40"
                            onClick={() => {
                              const nextTabs = moveItem(
                                draft.hero.tabs
                                  .slice()
                                  .sort((a, b) => a.sortOrder - b.sortOrder),
                                index,
                                1,
                              );
                              setDraft((prev) => ({
                                ...prev,
                                hero: { ...prev.hero, tabs: nextTabs },
                              }));
                            }}
                          >
                            <MaterialIcon
                              name="arrow_downward"
                              className="text-[16px]"
                            />
                          </button>
                        </div>
                      </div>
                      <div className="mt-3 grid gap-3 sm:grid-cols-2">
                        <label className="block text-sm">
                          <span className="mb-1 block text-slate-600">Label (en)</span>
                          <input
                            className="w-full rounded-lg border border-slate-300 px-3 py-2"
                            value={enLabel(tab.label)}
                            disabled={!canManage}
                            onChange={(event) =>
                              updateTab(tab.id, {
                                label: { ...tab.label, en: event.target.value },
                              })
                            }
                          />
                        </label>
                        <label className="block text-sm">
                          <span className="mb-1 block text-slate-600">Icon</span>
                          <select
                            className="w-full rounded-lg border border-slate-300 px-3 py-2"
                            value={tab.icon}
                            disabled={!canManage}
                            onChange={(event) =>
                              updateTab(tab.id, { icon: event.target.value })
                            }
                          >
                            {SEARCH_FILTER_ICON_ALLOWLIST.map((icon) => (
                              <option key={icon} value={icon}>
                                {icon}
                              </option>
                            ))}
                          </select>
                        </label>
                      </div>
                      <p className="mt-2 text-xs text-slate-400">
                        sortOrder {tab.sortOrder}
                      </p>
                    </li>
                  ))}
              </ul>
            </section>
          ) : (
            <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex flex-wrap items-center gap-3">
                <h2 className="text-sm font-semibold text-slate-900">
                  Service fields
                </h2>
                <label className="text-sm">
                  <span className="sr-only">Service</span>
                  <select
                    className="rounded-lg border border-slate-300 px-3 py-2"
                    value={serviceKey}
                    onChange={(event) =>
                      setServiceKey(event.target.value as SearchFilterServiceKey)
                    }
                  >
                    {SEARCH_FILTER_SERVICE_KEYS.map((key) => (
                      <option key={key} value={key}>
                        {key}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              {registry.heroFields.length === 0 &&
              registry.resultsFilters.length === 0 ? (
                <p className="mt-4 text-sm text-slate-600">
                  No editable field registry for <strong>{serviceKey}</strong> yet.
                  Tabs still work; field editors will appear when the service is
                  registered.
                </p>
              ) : (
                <div className="mt-4 space-y-6">
                  <FieldListEditor
                    title="Hero fields"
                    area="heroFields"
                    serviceKey={serviceKey}
                    fields={serviceConfig.heroFields}
                    canManage={canManage}
                    onUpdateField={updateField}
                    onUpdateOptions={updateOptions}
                    onReorder={(next) =>
                      setDraft((prev) => ({
                        ...prev,
                        services: {
                          ...prev.services,
                          [serviceKey]: {
                            ...prev.services[serviceKey],
                            heroFields: next,
                          },
                        },
                      }))
                    }
                  />
                  <FieldListEditor
                    title="Results filters"
                    area="resultsFilters"
                    serviceKey={serviceKey}
                    fields={serviceConfig.resultsFilters}
                    canManage={canManage}
                    onUpdateField={updateField}
                    onUpdateOptions={updateOptions}
                    onReorder={(next) =>
                      setDraft((prev) => ({
                        ...prev,
                        services: {
                          ...prev.services,
                          [serviceKey]: {
                            ...prev.services[serviceKey],
                            resultsFilters: next,
                          },
                        },
                      }))
                    }
                  />
                </div>
              )}
            </section>
          )}
        </div>

        <aside className="space-y-4">
          <section className="rounded-xl border border-slate-200 bg-slate-50 p-4">
            <h2 className="text-sm font-semibold text-slate-900">Draft preview</h2>
            <p className="mt-1 text-xs text-slate-500">
              Enabled hero tabs and {serviceKey} fields (draft only).
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {enabledTabs.map((tab) => (
                <span
                  key={tab.id}
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium ${
                    tab.id === draft.hero.defaultTab
                      ? "bg-blue-600 text-white"
                      : "bg-white text-slate-700 ring-1 ring-slate-200"
                  }`}
                >
                  <MaterialIcon name={tab.icon} className="text-[14px]" />
                  {enLabel(tab.label)}
                </span>
              ))}
            </div>
            <ul className="mt-4 space-y-2 text-sm text-slate-700">
              {serviceConfig.heroFields
                .filter((field) => {
                  const meta = getSearchFilterFieldMeta(
                    serviceKey,
                    "hero",
                    field.key,
                  );
                  if (!meta) return false;
                  return (
                    meta.visibility === "always_visible" || field.enabled
                  );
                })
                .sort((a, b) => a.sortOrder - b.sortOrder)
                .map((field) => (
                  <li key={`hero-${field.key}`} className="flex justify-between gap-2">
                    <span>{enLabel(field.label)}</span>
                    <span className="text-xs text-slate-400">hero</span>
                  </li>
                ))}
              {serviceConfig.resultsFilters
                .filter((field) => field.enabled)
                .sort((a, b) => a.sortOrder - b.sortOrder)
                .map((field) => (
                  <li
                    key={`results-${field.key}`}
                    className="flex justify-between gap-2"
                  >
                    <span>{enLabel(field.label)}</span>
                    <span className="text-xs text-slate-400">results</span>
                  </li>
                ))}
            </ul>
            {draft.hero.showAiTripPlanner ? (
              <p className="mt-3 text-xs font-medium text-blue-700">
                AI Trip Planner visible
              </p>
            ) : null}
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-600">
            <h2 className="text-sm font-semibold text-slate-900">Published snapshot</h2>
            <p className="mt-1">
              Default tab:{" "}
              <strong className="text-slate-800">
                {published.hero.defaultTab}
              </strong>
            </p>
            <p className="mt-1">
              Enabled tabs:{" "}
              {published.hero.tabs
                .filter((tab) => tab.enabled)
                .map((tab) => tab.id)
                .join(", ") || "none"}
            </p>
            <button
              type="button"
              className="mt-3 text-xs font-semibold text-blue-700 hover:underline disabled:opacity-50"
              disabled={!canManage || isPending || migrationPending}
              onClick={publishServerDraftOnly}
            >
              Publish current server draft only
            </button>
          </section>
        </aside>
      </div>
    </div>
  );
}

function FieldListEditor({
  title,
  area,
  serviceKey,
  fields,
  canManage,
  onUpdateField,
  onUpdateOptions,
  onReorder,
}: {
  title: string;
  area: "heroFields" | "resultsFilters";
  serviceKey: SearchFilterServiceKey;
  fields: SearchFilterFieldConfig[];
  canManage: boolean;
  onUpdateField: (
    area: "heroFields" | "resultsFilters",
    key: string,
    patch: Partial<SearchFilterFieldConfig>,
  ) => void;
  onUpdateOptions: (
    area: "heroFields" | "resultsFilters",
    key: string,
    options: SearchFilterOption[],
  ) => void;
  onReorder: (next: SearchFilterFieldConfig[]) => void;
}) {
  const sorted = fields.slice().sort((a, b) => a.sortOrder - b.sortOrder);
  const metaArea = area === "heroFields" ? "hero" : "results";

  return (
    <div>
      <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
        {title}
      </h3>
      <ul className="mt-2 space-y-3">
        {sorted.map((field, index) => {
          const meta = getSearchFilterFieldMeta(serviceKey, metaArea, field.key);
          const canToggle = meta
            ? canToggleSearchFilterFieldVisibility(meta.visibility)
            : false;
          return (
            <li key={field.key} className="rounded-lg border border-slate-200 p-3">
              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex items-center gap-2 text-sm font-medium text-slate-800">
                  <input
                    type="checkbox"
                    checked={field.enabled}
                    disabled={!canManage || !canToggle}
                    onChange={(event) =>
                      onUpdateField(area, field.key, {
                        enabled: event.target.checked,
                      })
                    }
                  />
                  {meta?.displayName ?? field.key}
                </label>
                {meta ? (
                  <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                    {meta.visibility}
                    {meta.optionsEditable ? " · options" : ""}
                    {meta.panelRequired ? " · panel required" : ""}
                  </span>
                ) : null}
                <div className="ms-auto flex gap-1">
                  <button
                    type="button"
                    aria-label={`Move ${field.key} up`}
                    disabled={!canManage || index === 0}
                    className="rounded border border-slate-200 p-1 disabled:opacity-40"
                    onClick={() => onReorder(moveItem(sorted, index, -1))}
                  >
                    <MaterialIcon name="arrow_upward" className="text-[16px]" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Move ${field.key} down`}
                    disabled={!canManage || index === sorted.length - 1}
                    className="rounded border border-slate-200 p-1 disabled:opacity-40"
                    onClick={() => onReorder(moveItem(sorted, index, 1))}
                  >
                    <MaterialIcon name="arrow_downward" className="text-[16px]" />
                  </button>
                </div>
              </div>
              <label className="mt-3 block text-sm">
                <span className="mb-1 block text-slate-600">Label (en)</span>
                <input
                  className="w-full rounded-lg border border-slate-300 px-3 py-2"
                  value={enLabel(field.label)}
                  disabled={!canManage}
                  onChange={(event) =>
                    onUpdateField(area, field.key, {
                      label: { ...field.label, en: event.target.value },
                    })
                  }
                />
              </label>
              {meta?.optionsEditable ? (
                <OptionsEditor
                  options={field.options ?? []}
                  canManage={canManage}
                  onChange={(options) =>
                    onUpdateOptions(area, field.key, options)
                  }
                />
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function OptionsEditor({
  options,
  canManage,
  onChange,
}: {
  options: SearchFilterOption[];
  canManage: boolean;
  onChange: (options: SearchFilterOption[]) => void;
}) {
  return (
    <div className="mt-3 space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
          Options
        </span>
        <button
          type="button"
          disabled={!canManage}
          className="text-xs font-semibold text-blue-700 hover:underline disabled:opacity-50"
          onClick={() =>
            onChange([
              ...options,
              { value: `option_${options.length + 1}`, label: { en: "New option" } },
            ])
          }
        >
          Add option
        </button>
      </div>
      {options.map((option, index) => (
        <div
          key={`${option.value}-${index}`}
          className="grid gap-2 rounded-md bg-slate-50 p-2 sm:grid-cols-[1fr_1fr_auto]"
        >
          <label className="block text-xs">
            <span className="mb-1 block text-slate-500">Value</span>
            <input
              className="w-full rounded border border-slate-300 px-2 py-1.5 text-sm"
              value={option.value}
              disabled={!canManage}
              onChange={(event) => {
                const next = options.map((item, itemIndex) =>
                  itemIndex === index
                    ? { ...item, value: event.target.value }
                    : item,
                );
                onChange(next);
              }}
            />
          </label>
          <label className="block text-xs">
            <span className="mb-1 block text-slate-500">Label (en)</span>
            <input
              className="w-full rounded border border-slate-300 px-2 py-1.5 text-sm"
              value={enLabel(option.label)}
              disabled={!canManage}
              onChange={(event) => {
                const next = options.map((item, itemIndex) =>
                  itemIndex === index
                    ? {
                        ...item,
                        label: { ...item.label, en: event.target.value },
                      }
                    : item,
                );
                onChange(next);
              }}
            />
          </label>
          <button
            type="button"
            aria-label="Remove option"
            disabled={!canManage}
            className="self-end rounded border border-slate-200 p-1.5 text-slate-500 disabled:opacity-40"
            onClick={() =>
              onChange(options.filter((_, itemIndex) => itemIndex !== index))
            }
          >
            <MaterialIcon name="delete" className="text-[16px]" />
          </button>
        </div>
      ))}
    </div>
  );
}
