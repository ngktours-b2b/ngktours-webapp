"use client";

import { useMemo, useState, useTransition } from "react";
import {
  createCmsDestinationAction,
  deleteCmsDestinationAction,
  updateCmsDestinationAction,
  type DestinationActionState,
} from "@/app/cmsadmin/dashboard/content/destinations/actions";
import { MaterialIcon } from "@/components/ui/MaterialIcon";
import type { CmsDestination } from "@/types/media";

type Props = {
  initialDestinations: CmsDestination[];
  canManage: boolean;
  migrationPending: boolean;
};

type Draft = {
  name: string;
  slug: string;
  countryCode: string;
  isActive: boolean;
  sortOrder: string;
};

const emptyDraft = (): Draft => ({
  name: "",
  slug: "",
  countryCode: "",
  isActive: true,
  sortOrder: "100",
});

function toDraft(destination: CmsDestination): Draft {
  return {
    name: destination.name,
    slug: destination.slug,
    countryCode: destination.countryCode,
    isActive: destination.isActive,
    sortOrder: String(destination.sortOrder),
  };
}

export function DestinationsManagementClient({
  initialDestinations,
  canManage,
  migrationPending,
}: Props) {
  const [destinations, setDestinations] = useState(initialDestinations);
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<DestinationActionState | null>(null);
  const [isPending, startTransition] = useTransition();

  const sorted = useMemo(
    () =>
      [...destinations].sort(
        (a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name),
      ),
    [destinations],
  );

  const applyResult = (result: DestinationActionState, nextList?: CmsDestination[]) => {
    setFeedback(result);
    if (result.ok && nextList) {
      setDestinations(nextList);
    }
  };

  const resetForm = () => {
    setEditingId(null);
    setDraft(emptyDraft());
  };

  const beginEdit = (destination: CmsDestination) => {
    setEditingId(destination.id);
    setDraft(toDraft(destination));
    setFeedback(null);
  };

  const submit = () => {
    if (!canManage) return;

    const payload = {
      name: draft.name,
      slug: draft.slug,
      countryCode: draft.countryCode,
      isActive: draft.isActive,
      sortOrder: Number.parseInt(draft.sortOrder, 10) || 100,
    };

    startTransition(async () => {
      if (editingId) {
        const result = await updateCmsDestinationAction({ id: editingId, ...payload });
        if (result.ok && result.destination) {
          applyResult(
            result,
            destinations.map((item) =>
              item.id === editingId ? result.destination! : item,
            ),
          );
          resetForm();
          return;
        }
        applyResult(result);
        return;
      }

      const result = await createCmsDestinationAction(payload);
      if (result.ok && result.destination) {
        applyResult(result, [...destinations, result.destination]);
        resetForm();
        return;
      }
      applyResult(result);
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
      if (result.ok) {
        applyResult(
          result,
          destinations.filter((item) => item.id !== destination.id),
        );
        if (editingId === destination.id) resetForm();
        return;
      }
      applyResult(result);
    });
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-slate-900">Destinations</h1>
        <p className="mt-1 max-w-2xl text-sm text-slate-500">
          Manage destination reference records used by the media gallery and catalog filters.
          Only Super Admins or staff with the explicit{" "}
          <code className="rounded bg-slate-100 px-1 text-xs">cms.destinations.manage</code>{" "}
          permission can create, update, or delete destinations.
        </p>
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

      {canManage ? (
        <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <h2 className="text-sm font-semibold text-slate-900">
            {editingId ? "Edit destination" : "Add destination"}
          </h2>
          <div className="mt-4 grid gap-3 md:grid-cols-2">
            <label className="block text-sm">
              <span className="mb-1 block font-medium text-slate-700">Name</span>
              <input
                value={draft.name}
                onChange={(event) =>
                  setDraft((current) => ({ ...current, name: event.target.value }))
                }
                className="w-full rounded-lg border border-slate-200 px-3 py-2"
                maxLength={120}
                disabled={isPending}
              />
            </label>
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
              <span className="mb-1 block font-medium text-slate-700">Country code</span>
              <input
                value={draft.countryCode}
                onChange={(event) =>
                  setDraft((current) => ({
                    ...current,
                    countryCode: event.target.value.toUpperCase(),
                  }))
                }
                className="w-full rounded-lg border border-slate-200 px-3 py-2"
                maxLength={8}
                disabled={isPending}
              />
            </label>
            <label className="block text-sm">
              <span className="mb-1 block font-medium text-slate-700">Sort order</span>
              <input
                type="number"
                value={draft.sortOrder}
                onChange={(event) =>
                  setDraft((current) => ({ ...current, sortOrder: event.target.value }))
                }
                className="w-full rounded-lg border border-slate-200 px-3 py-2"
                disabled={isPending}
              />
            </label>
          </div>
          <label className="mt-3 inline-flex items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={draft.isActive}
              onChange={(event) =>
                setDraft((current) => ({ ...current, isActive: event.target.checked }))
              }
              disabled={isPending}
            />
            Active (publicly readable)
          </label>
          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={submit}
              disabled={isPending}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-3 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-60"
            >
              <MaterialIcon name={editingId ? "save" : "add"} className="!text-[18px]" />
              {editingId ? "Save changes" : "Create destination"}
            </button>
            {editingId ? (
              <button
                type="button"
                onClick={resetForm}
                disabled={isPending}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
              >
                Cancel
              </button>
            ) : null}
          </div>
        </section>
      ) : null}

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <table className="min-w-full text-left text-sm">
          <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-4 py-3 font-semibold">Name</th>
              <th className="px-4 py-3 font-semibold">Slug</th>
              <th className="px-4 py-3 font-semibold">Country</th>
              <th className="px-4 py-3 font-semibold">Sort</th>
              <th className="px-4 py-3 font-semibold">Status</th>
              {canManage ? (
                <th className="px-4 py-3 font-semibold">Actions</th>
              ) : null}
            </tr>
          </thead>
          <tbody>
            {sorted.length === 0 ? (
              <tr>
                <td
                  colSpan={canManage ? 6 : 5}
                  className="px-4 py-8 text-center text-slate-500"
                >
                  No destinations found.
                </td>
              </tr>
            ) : (
              sorted.map((destination) => (
                <tr key={destination.id} className="border-t border-slate-100">
                  <td className="px-4 py-3 font-medium text-slate-900">
                    {destination.name}
                  </td>
                  <td className="px-4 py-3 text-slate-600">{destination.slug}</td>
                  <td className="px-4 py-3 text-slate-600">
                    {destination.countryCode || "—"}
                  </td>
                  <td className="px-4 py-3 text-slate-600">{destination.sortOrder}</td>
                  <td className="px-4 py-3">
                    <span
                      className={`inline-flex rounded-md px-2 py-0.5 text-xs font-semibold ${
                        destination.isActive
                          ? "bg-emerald-50 text-emerald-700"
                          : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      {destination.isActive ? "Active" : "Inactive"}
                    </span>
                  </td>
                  {canManage ? (
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => beginEdit(destination)}
                          disabled={isPending}
                          className="rounded-md border border-slate-200 px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => remove(destination)}
                          disabled={isPending}
                          className="rounded-md border border-rose-200 px-2 py-1 text-xs font-medium text-rose-700 hover:bg-rose-50 disabled:opacity-60"
                        >
                          Delete
                        </button>
                      </div>
                    </td>
                  ) : null}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </section>
    </div>
  );
}
