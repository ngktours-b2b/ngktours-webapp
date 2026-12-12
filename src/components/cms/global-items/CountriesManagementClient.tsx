"use client";

import { useMemo, useState, useTransition } from "react";
import {
  reorderGlobalCountriesAction,
  toggleGlobalCountryEnabledAction,
  upsertGlobalCountryAction,
  type CountriesActionState,
} from "@/app/cmsadmin/dashboard/global-items/countries/actions";
import { CountryFlag } from "@/components/ui/CountryFlag";
import { MaterialIcon } from "@/components/ui/MaterialIcon";
import { filterGlobalCountries } from "@/lib/global-items/countries/helpers";
import type { CmsGlobalCountry } from "@/types/global-items";

type Props = {
  initialCountries: CmsGlobalCountry[];
  migrationPending: boolean;
  initialError: string | null;
  canManage: boolean;
};

type StatusFilter = "all" | "enabled" | "disabled";

type CountryDraft = {
  id: string | null;
  name: string;
  codeAlpha2: string;
  codeAlpha3: string;
  flagAsset: string;
  sortOrder: string;
  isEnabled: boolean;
};

function createEmptyDraft(nextSortOrder: number): CountryDraft {
  return {
    id: null,
    name: "",
    codeAlpha2: "",
    codeAlpha3: "",
    flagAsset: "",
    sortOrder: String(nextSortOrder),
    isEnabled: true,
  };
}

function toDraft(country: CmsGlobalCountry): CountryDraft {
  return {
    id: country.id,
    name: country.name,
    codeAlpha2: country.codeAlpha2,
    codeAlpha3: country.codeAlpha3 ?? "",
    flagAsset: country.flagAsset ?? country.codeAlpha2.toLowerCase(),
    sortOrder: String(country.sortOrder),
    isEnabled: country.isEnabled,
  };
}

export function CountriesManagementClient({
  initialCountries,
  migrationPending,
  initialError,
  canManage,
}: Props) {
  const [countries, setCountries] = useState<CmsGlobalCountry[]>(initialCountries);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [editorOpen, setEditorOpen] = useState(false);
  const [draft, setDraft] = useState<CountryDraft>(() => createEmptyDraft(1000));
  const [feedback, setFeedback] = useState<CountriesActionState | null>(
    initialError ? { ok: false, message: null, error: initialError } : null,
  );
  const [isPending, startTransition] = useTransition();

  const sortedCountries = useMemo(
    () =>
      [...countries].sort(
        (a, b) =>
          a.sortOrder - b.sortOrder ||
          a.name.localeCompare(b.name) ||
          a.codeAlpha2.localeCompare(b.codeAlpha2),
      ),
    [countries],
  );

  const stats = useMemo(() => {
    let enabled = 0;
    for (const c of countries) {
      if (c.isEnabled) enabled += 1;
    }
    return {
      total: countries.length,
      enabled,
      disabled: countries.length - enabled,
    };
  }, [countries]);

  const filteredCountries = useMemo(() => {
    const byQuery = filterGlobalCountries(sortedCountries, query);
    if (statusFilter === "enabled") {
      return byQuery.filter((c) => c.isEnabled);
    }
    if (statusFilter === "disabled") {
      return byQuery.filter((c) => !c.isEnabled);
    }
    return byQuery;
  }, [sortedCountries, query, statusFilter]);

  const canQuickReorder =
    canManage && !migrationPending && query.trim() === "" && statusFilter === "all";

  const applyActionResult = (result: CountriesActionState) => {
    setFeedback(result);
    if (result.ok && result.countries) {
      setCountries(result.countries);
    }
  };

  const openCreate = () => {
    const maxSort = sortedCountries.reduce(
      (max, c) => (c.sortOrder > max ? c.sortOrder : max),
      0,
    );
    setDraft(createEmptyDraft(Math.min(maxSort + 10, 100000)));
    setEditorOpen(true);
    setFeedback(null);
  };

  const openEdit = (country: CmsGlobalCountry) => {
    setDraft(toDraft(country));
    setEditorOpen(true);
    setFeedback(null);
  };

  const closeEditor = () => {
    setEditorOpen(false);
  };

  const handleSave = () => {
    if (!canManage || migrationPending) return;
    startTransition(async () => {
      const result = await upsertGlobalCountryAction({
        id: draft.id,
        codeAlpha2: draft.codeAlpha2,
        codeAlpha3: draft.codeAlpha3 || null,
        name: draft.name,
        flagAsset: draft.flagAsset || null,
        isEnabled: draft.isEnabled,
        sortOrder: draft.sortOrder,
      });
      applyActionResult(result);
      if (result.ok) {
        setEditorOpen(false);
      }
    });
  };

  const handleToggleEnabled = (country: CmsGlobalCountry) => {
    if (!canManage || migrationPending) return;
    startTransition(async () => {
      const result = await toggleGlobalCountryEnabledAction({
        id: country.id,
        isEnabled: !country.isEnabled,
      });
      applyActionResult(result);
    });
  };

  const handleMove = (index: number, delta: -1 | 1) => {
    if (!canQuickReorder) return;
    const target = index + delta;
    if (target < 0 || target >= sortedCountries.length) return;
    const next = [...sortedCountries];
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    const orderedIds = next.map((c) => c.id);

    startTransition(async () => {
      const result = await reorderGlobalCountriesAction(orderedIds);
      applyActionResult(result);
    });
  };

  const previewAlpha2 = draft.codeAlpha2.trim().toUpperCase();
  const previewFlag =
    draft.flagAsset.trim().toLowerCase() || previewAlpha2.toLowerCase();

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-blue-600">
            Global Items
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
            Countries
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Centralized ISO 3166-1 country catalogue powering country dropdowns across NGK Tours.
          </p>
        </div>

        <button
          type="button"
          onClick={openCreate}
          disabled={!canManage || migrationPending || isPending}
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <MaterialIcon name="add" className="text-[18px]" />
          <span>Add Country</span>
        </button>
      </div>

      {/* Migration pending notice */}
      {migrationPending ? (
        <div
          role="alert"
          className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
        >
          <p className="font-semibold">Database patch required</p>
          <p className="mt-1 text-amber-800">
            Apply the latest <code className="rounded bg-amber-100 px-1 py-0.5 text-xs">database-ngk-patch.sql</code> in the Supabase SQL Editor to create{" "}
            <code className="rounded bg-amber-100 px-1 py-0.5 text-xs">public.cms_global_countries</code> and seed the ISO 3166-1 countries list.
          </p>
        </div>
      ) : null}

      {/* Feedback banner */}
      {feedback && (feedback.error || feedback.message) ? (
        <div
          role={feedback.error ? "alert" : "status"}
          className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${
            feedback.error
              ? "border-red-200 bg-red-50 text-red-800"
              : "border-emerald-200 bg-emerald-50 text-emerald-800"
          }`}
        >
          <span>{feedback.error ?? feedback.message}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            aria-label="Dismiss notification"
            className="rounded p-1 opacity-70 hover:opacity-100"
          >
            <MaterialIcon name="close" className="text-[16px]" />
          </button>
        </div>
      ) : null}

      {/* Summary Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
            Total Countries
          </p>
          <p className="mt-1 text-2xl font-bold text-slate-900">{stats.total}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-emerald-600">
            Enabled (Visible in Dropdowns)
          </p>
          <p className="mt-1 text-2xl font-bold text-slate-900">{stats.enabled}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
            Disabled
          </p>
          <p className="mt-1 text-2xl font-bold text-slate-900">{stats.disabled}</p>
        </div>
      </div>

      {/* Add / Edit Form Card */}
      {editorOpen ? (
        <section
          aria-label={draft.id ? "Edit Country" : "Add Country"}
          className="rounded-xl border border-blue-200 bg-white p-5 shadow-xs"
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h2 className="text-base font-semibold text-slate-900">
              {draft.id ? "Edit Country" : "Add Country"}
            </h2>
            <button
              type="button"
              onClick={closeEditor}
              aria-label="Close country form"
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
            >
              <MaterialIcon name="close" className="text-[18px]" />
            </button>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <label className="block text-sm">
              <span className="mb-1 block font-medium text-slate-700">
                Display Name *
              </span>
              <input
                type="text"
                value={draft.name}
                maxLength={120}
                onChange={(e) => setDraft((prev) => ({ ...prev, name: e.target.value }))}
                placeholder="United Arab Emirates"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              />
            </label>

            <label className="block text-sm">
              <span className="mb-1 block font-medium text-slate-700">
                ISO Alpha-2 Code *
              </span>
              <input
                type="text"
                value={draft.codeAlpha2}
                maxLength={2}
                onChange={(e) => {
                  const nextCode = e.target.value.toUpperCase().replace(/[^A-Z]/g, "");
                  setDraft((prev) => ({
                    ...prev,
                    codeAlpha2: nextCode,
                    flagAsset:
                      prev.flagAsset === prev.codeAlpha2.toLowerCase() || !prev.flagAsset
                        ? nextCode.toLowerCase()
                        : prev.flagAsset,
                  }));
                }}
                placeholder="AE"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm uppercase text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              />
            </label>

            <label className="block text-sm">
              <span className="mb-1 block font-medium text-slate-700">
                ISO Alpha-3 Code
              </span>
              <input
                type="text"
                value={draft.codeAlpha3}
                maxLength={3}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    codeAlpha3: e.target.value.toUpperCase().replace(/[^A-Z]/g, ""),
                  }))
                }
                placeholder="ARE"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm uppercase text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              />
            </label>

            <label className="block text-sm">
              <span className="mb-1 block font-medium text-slate-700">
                Flag SVG Asset Key
              </span>
              <input
                type="text"
                value={draft.flagAsset}
                maxLength={120}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    flagAsset: e.target.value.toLowerCase().replace(/[^a-z0-9/_.-]/g, ""),
                  }))
                }
                placeholder="ae"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              />
              <span className="mt-1 block text-xs text-slate-500">
                Resolves to <code>/flags/4x3/{previewFlag || "xx"}.svg</code>
              </span>
            </label>

            <label className="block text-sm">
              <span className="mb-1 block font-medium text-slate-700">
                Sort Order
              </span>
              <input
                type="number"
                min={0}
                max={100000}
                value={draft.sortOrder}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, sortOrder: e.target.value }))
                }
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              />
            </label>

            <div className="flex flex-col justify-between text-sm">
              <span className="mb-1 block font-medium text-slate-700">
                Dropdown Preview
              </span>
              <div className="flex h-[38px] items-center gap-2.5 rounded-lg border border-slate-200 bg-slate-50 px-3">
                <CountryFlag
                  codeAlpha2={previewAlpha2 || "--"}
                  flagAsset={previewFlag || null}
                />
                <span className="truncate text-sm font-medium text-slate-800">
                  {draft.name.trim() || "Country Name"}
                </span>
              </div>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-4 border-t border-slate-100 pt-4">
            <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-medium text-slate-700">
              <input
                type="checkbox"
                checked={draft.isEnabled}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, isEnabled: e.target.checked }))
                }
                className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
              />
              <span>Enabled (available in public and CMS country dropdowns)</span>
            </label>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={closeEditor}
                disabled={isPending}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSave}
                disabled={isPending || !draft.name.trim() || draft.codeAlpha2.trim().length !== 2}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <MaterialIcon name="save" className="text-[17px]" />
                <span>{draft.id ? "Save Changes" : "Create Country"}</span>
              </button>
            </div>
          </div>
        </section>
      ) : null}

      {/* Search & Filter Toolbar */}
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 max-w-md">
          <MaterialIcon
            name="search"
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[18px] text-slate-400"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by country name or ISO code..."
            aria-label="Search countries"
            className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
          />
        </div>

        <div className="flex items-center gap-2" role="group" aria-label="Filter by status">
          {(
            [
              { id: "all", label: `All (${stats.total})` },
              { id: "enabled", label: `Enabled (${stats.enabled})` },
              { id: "disabled", label: `Disabled (${stats.disabled})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                statusFilter === tab.id
                  ? "bg-blue-50 text-blue-700 ring-1 ring-inset ring-blue-200"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200/70"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Countries Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <th className="px-4 py-3">Country</th>
                <th className="px-4 py-3">Alpha-2</th>
                <th className="px-4 py-3">Alpha-3</th>
                <th className="px-4 py-3">Sort</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredCountries.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-sm text-slate-500">
                    {migrationPending
                      ? "Apply the database patch to load countries."
                      : "No countries match the current search or filter."}
                  </td>
                </tr>
              ) : (
                filteredCountries.map((country, idx) => (
                  <tr key={country.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2.5">
                        <CountryFlag
                          codeAlpha2={country.codeAlpha2}
                          flagAsset={country.flagAsset}
                        />
                        <span className="font-medium text-slate-900">
                          {country.name}
                        </span>
                      </div>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-700">
                      {country.codeAlpha2}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-500">
                      {country.codeAlpha3 ?? "—"}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      <div className="flex items-center gap-1">
                        <span className="min-w-[2.75rem] font-mono">
                          {country.sortOrder}
                        </span>
                        {canQuickReorder ? (
                          <div className="inline-flex items-center gap-0.5">
                            <button
                              type="button"
                              onClick={() => handleMove(idx, -1)}
                              disabled={isPending || idx === 0}
                              aria-label={`Move ${country.name} up`}
                              className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30"
                            >
                              <MaterialIcon name="arrow_upward" className="text-[15px]" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleMove(idx, 1)}
                              disabled={isPending || idx === sortedCountries.length - 1}
                              aria-label={`Move ${country.name} down`}
                              className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30"
                            >
                              <MaterialIcon name="arrow_downward" className="text-[15px]" />
                            </button>
                          </div>
                        ) : null}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          country.isEnabled
                            ? "bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-200"
                            : "bg-slate-100 text-slate-600 ring-1 ring-inset ring-slate-200"
                        }`}
                      >
                        {country.isEnabled ? "Enabled" : "Disabled"}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleToggleEnabled(country)}
                          disabled={!canManage || isPending}
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                        >
                          {country.isEnabled ? "Disable" : "Enable"}
                        </button>
                        <button
                          type="button"
                          onClick={() => openEdit(country)}
                          disabled={!canManage || isPending}
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-blue-700 hover:bg-blue-50 disabled:opacity-50"
                        >
                          Edit
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
