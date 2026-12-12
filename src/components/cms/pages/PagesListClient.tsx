"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import {
  createCmsPageAction,
  type CmsPageActionState,
} from "@/app/cmsadmin/dashboard/content/pages/actions";
import { MaterialIcon } from "@/components/ui/MaterialIcon";
import { CMS_PAGE_ROUTE_BINDINGS } from "@/lib/cms/pages/route-bindings";
import type { CmsPageKind, CmsPageListItem } from "@/types/cms-pages";

type Props = {
  initialPages: CmsPageListItem[];
  migrationPending: boolean;
};

type CreateDraft = {
  slug: string;
  title: string;
  pageKind: CmsPageKind;
  contextType: "destination" | "";
};

const emptyDraft = (): CreateDraft => ({
  slug: "",
  title: "",
  pageKind: "standard",
  contextType: "",
});

function statusBadge(status: CmsPageListItem["status"]) {
  if (status === "published") {
    return (
      <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-emerald-700">
        Published
      </span>
    );
  }
  return (
    <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-amber-800">
      Draft
    </span>
  );
}

function formatDate(value: string | null): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString();
}

export function PagesListClient({ initialPages, migrationPending }: Props) {
  const router = useRouter();
  const [pages, setPages] = useState(initialPages);
  const [draft, setDraft] = useState<CreateDraft>(emptyDraft);
  const [feedback, setFeedback] = useState<CmsPageActionState | null>(null);
  const [isPending, startTransition] = useTransition();

  const createPage = () => {
    startTransition(async () => {
      const result = await createCmsPageAction({
        slug: draft.slug,
        title: draft.title,
        pageKind: draft.pageKind,
        contextType: draft.pageKind === "dynamic_template" ? draft.contextType || null : null,
      });
      setFeedback(result);
      if (!result.ok || !result.page) return;

      setPages((current) => {
        const nextItem: CmsPageListItem = {
          id: result.page!.id,
          slug: result.page!.slug,
          title: result.page!.title,
          pageKind: result.page!.pageKind,
          contextType: result.page!.contextType,
          status: result.page!.status,
          updatedAt: result.page!.updatedAt,
          publishedAt: result.page!.publishedAt,
        };
        return [nextItem, ...current.filter((item) => item.slug !== nextItem.slug)];
      });
      setDraft(emptyDraft());
      router.push(`/cmsadmin/dashboard/content/pages/${result.page.slug}`);
    });
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-slate-900">Pages</h1>
        <p className="mt-1 max-w-2xl text-sm text-slate-500">
          Compose storefront layouts with reusable section templates. Header and footer stay
          global site chrome and are not edited here.
        </p>
      </div>

      {migrationPending ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          CMS page RPCs may not be fully available yet. Apply the latest{" "}
          <code>database-ngk-patch.sql</code> in Supabase if this persists.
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

      <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <h2 className="text-sm font-semibold text-slate-900">Create page</h2>
        <div className="mt-4 grid gap-3 md:grid-cols-2">
          <label className="block text-sm">
            <span className="mb-1 block font-medium text-slate-700">Title</span>
            <input
              value={draft.title}
              onChange={(event) =>
                setDraft((current) => ({ ...current, title: event.target.value }))
              }
              className="w-full rounded-lg border border-slate-200 px-3 py-2"
              maxLength={200}
              disabled={isPending || migrationPending}
            />
          </label>
          <label className="block text-sm">
            <span className="mb-1 block font-medium text-slate-700">Slug</span>
            <input
              value={draft.slug}
              onChange={(event) =>
                setDraft((current) => ({ ...current, slug: event.target.value }))
              }
              placeholder="home, all-destinations, …"
              className="w-full rounded-lg border border-slate-200 px-3 py-2"
              maxLength={80}
              disabled={isPending || migrationPending}
            />
          </label>
          <label className="block text-sm">
            <span className="mb-1 block font-medium text-slate-700">Page kind</span>
            <select
              value={draft.pageKind}
              onChange={(event) =>
                setDraft((current) => ({
                  ...current,
                  pageKind: event.target.value as CmsPageKind,
                  contextType:
                    event.target.value === "dynamic_template" ? current.contextType || "destination" : "",
                }))
              }
              className="w-full rounded-lg border border-slate-200 px-3 py-2"
              disabled={isPending || migrationPending}
            >
              <option value="standard">Standard</option>
              <option value="dynamic_template">Dynamic template</option>
            </select>
          </label>
          {draft.pageKind === "dynamic_template" ? (
            <label className="block text-sm">
              <span className="mb-1 block font-medium text-slate-700">Context type</span>
              <select
                value={draft.contextType || "destination"}
                onChange={(event) =>
                  setDraft((current) => ({
                    ...current,
                    contextType: event.target.value as "destination",
                  }))
                }
                className="w-full rounded-lg border border-slate-200 px-3 py-2"
                disabled={isPending || migrationPending}
              >
                <option value="destination">Destination</option>
              </select>
            </label>
          ) : null}
        </div>
        <div className="mt-4">
          <button
            type="button"
            onClick={createPage}
            disabled={isPending || migrationPending || !draft.title.trim()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-2 text-sm font-semibold text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            <MaterialIcon name="add" className="text-[18px]" />
            Create page
          </button>
        </div>
        <p className="mt-3 text-xs text-slate-500">
          Known route bindings:{" "}
          {CMS_PAGE_ROUTE_BINDINGS.map((binding) => binding.slug).join(", ")}.
        </p>
      </section>

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-200 px-4 py-3">
          <h2 className="text-sm font-semibold text-slate-900">All pages</h2>
        </div>
        {pages.length === 0 ? (
          <p className="px-4 py-8 text-sm text-slate-500">No CMS pages yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-semibold">Title</th>
                  <th className="px-4 py-3 font-semibold">Slug</th>
                  <th className="px-4 py-3 font-semibold">Kind</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 font-semibold">Updated</th>
                  <th className="px-4 py-3 font-semibold"> </th>
                </tr>
              </thead>
              <tbody>
                {pages.map((page) => (
                  <tr key={page.id} className="border-t border-slate-100">
                    <td className="px-4 py-3 font-medium text-slate-900">{page.title}</td>
                    <td className="px-4 py-3 text-slate-600">{page.slug}</td>
                    <td className="px-4 py-3 text-slate-600">
                      {page.pageKind === "dynamic_template" ? "Dynamic" : "Standard"}
                      {page.contextType ? ` · ${page.contextType}` : ""}
                    </td>
                    <td className="px-4 py-3">{statusBadge(page.status)}</td>
                    <td className="px-4 py-3 text-slate-500">{formatDate(page.updatedAt)}</td>
                    <td className="px-4 py-3 text-end">
                      <Link
                        href={`/cmsadmin/dashboard/content/pages/${page.slug}`}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-blue-700 transition hover:bg-blue-50"
                      >
                        Edit
                        <MaterialIcon name="chevron_right" className="text-[16px]" />
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
