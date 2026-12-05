"use client";

import Image from "next/image";
import { useMemo, useState, useTransition } from "react";
import {
  confirmMediaUploadAction,
  createMediaPresignedUploadAction,
  deleteMediaAssetsAction,
  searchMediaAssetsAction,
  updateMediaMetadataAction,
} from "@/app/cmsadmin/dashboard/settings/media-gallery/actions";
import { MaterialIcon } from "@/components/ui/MaterialIcon";
import { Modal } from "@/components/ui/Modal";
import {
  MEDIA_CATEGORIES,
  MEDIA_ROLES,
  type CmsDestination,
  type MediaAsset,
  type MediaCategory,
  type MediaListResult,
  type MediaRole,
  type MediaSortOption,
} from "@/types/media";
import "@/styles/pages/cms/media.css";

type Props = {
  initialResult: MediaListResult;
  destinations: CmsDestination[];
  maxUploadBytes: number;
  allowedMimeTypes: string[];
  migrationPending: boolean;
  canManage: boolean;
};

type UploadDraft = {
  file: File;
  previewUrl: string;
  progress: number;
  status: "queued" | "uploading" | "success" | "error";
  error?: string;
  width?: number;
  height?: number;
};

type ViewMode = "grid" | "list";

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function categoryLabel(category: string): string {
  if (category === "other") return "Other CMS Media";
  return category.charAt(0).toUpperCase() + category.slice(1);
}

async function readImageDimensions(
  file: File,
): Promise<{ width: number; height: number } | null> {
  if (!file.type.startsWith("image/") || file.type === "image/svg+xml") {
    return null;
  }
  try {
    const bitmap = await createImageBitmap(file);
    const dims = { width: bitmap.width, height: bitmap.height };
    bitmap.close();
    return dims;
  } catch {
    const url = URL.createObjectURL(file);
    return await new Promise((resolve) => {
      const img = new window.Image();
      img.onload = () => {
        resolve({ width: img.naturalWidth, height: img.naturalHeight });
        URL.revokeObjectURL(url);
      };
      img.onerror = () => {
        resolve(null);
        URL.revokeObjectURL(url);
      };
      img.src = url;
    });
  }
}

export function MediaGalleryClient({
  initialResult,
  destinations,
  maxUploadBytes,
  allowedMimeTypes,
  migrationPending,
  canManage,
}: Props) {
  const [result, setResult] = useState(initialResult);
  const [viewMode, setViewMode] = useState<ViewMode>("grid");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [activeId, setActiveId] = useState<string | null>(
    initialResult.items[0]?.id ?? null,
  );
  const [category, setCategory] = useState<MediaCategory | "all">("all");
  const [destinationSlug, setDestinationSlug] = useState<string | "all">("all");
  const [mediaKind, setMediaKind] = useState<"all" | "image">("all");
  const [sort, setSort] = useState<MediaSortOption>("newest");
  const [search, setSearch] = useState("");
  const [unusedOnly, setUnusedOnly] = useState(false);
  const [uploadedAfter, setUploadedAfter] = useState("");
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [forceDelete, setForceDelete] = useState(false);
  const [drafts, setDrafts] = useState<UploadDraft[]>([]);
  const [dropActive, setDropActive] = useState(false);
  const [isPending, startTransition] = useTransition();

  const [uploadCategory, setUploadCategory] = useState<MediaCategory>("tours");
  const [uploadDestination, setUploadDestination] = useState(destinations[0]?.slug ?? "");
  const [uploadContentSlug, setUploadContentSlug] = useState("");
  const [uploadContentTitle, setUploadContentTitle] = useState("");
  const [uploadRole, setUploadRole] = useState<MediaRole>("gallery");
  const [uploadAlt, setUploadAlt] = useState("");
  const [uploadDescription, setUploadDescription] = useState("");
  const [replaceTargetId, setReplaceTargetId] = useState<string | null>(null);

  const [editAlt, setEditAlt] = useState("");
  const [editDescription, setEditDescription] = useState("");

  const activeItem = useMemo(
    () => result.items.find((item) => item.id === activeId) ?? null,
    [result.items, activeId],
  );

  const syncActiveMetadata = (item: MediaAsset | null) => {
    setEditAlt(item?.altText ?? "");
    setEditDescription(item?.description ?? "");
  };

  const refresh = (page = 1) => {
    startTransition(async () => {
      const response = await searchMediaAssetsAction({
        page,
        pageSize: result.pageSize,
        category,
        destinationSlug,
        mediaKind,
        sort,
        search,
        unusedOnly,
        uploadedAfter: uploadedAfter || undefined,
      });
      if (!response.ok) {
        setFeedback({ ok: false, text: response.error });
        return;
      }
      setResult(response.result);
      const nextActive =
        response.result.items.find((item) => item.id === activeId) ??
        response.result.items[0] ??
        null;
      setActiveId(nextActive?.id ?? null);
      syncActiveMetadata(nextActive);
    });
  };

  const clearFilters = () => {
    setCategory("all");
    setDestinationSlug("all");
    setMediaKind("all");
    setSort("newest");
    setSearch("");
    setUnusedOnly(false);
    setUploadedAfter("");
    startTransition(async () => {
      const response = await searchMediaAssetsAction({
        page: 1,
        pageSize: result.pageSize,
        sort: "newest",
      });
      if (response.ok) {
        setResult(response.result);
        setActiveId(response.result.items[0]?.id ?? null);
        syncActiveMetadata(response.result.items[0] ?? null);
      }
    });
  };

  const toggleSelected = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const queueFiles = async (files: FileList | File[]) => {
    const list = Array.from(files);
    const next: UploadDraft[] = [];
    for (const file of list) {
      if (!allowedMimeTypes.includes(file.type)) {
        setFeedback({ ok: false, text: `Unsupported file type: ${file.name}` });
        continue;
      }
      if (file.size > maxUploadBytes) {
        setFeedback({
          ok: false,
          text: `${file.name} exceeds the ${formatBytes(maxUploadBytes)} upload limit.`,
        });
        continue;
      }
      const dims = await readImageDimensions(file);
      if (dims && (dims.width > 20000 || dims.height > 20000)) {
        setFeedback({ ok: false, text: `${file.name} exceeds maximum image dimensions.` });
        continue;
      }
      next.push({
        file,
        previewUrl: URL.createObjectURL(file),
        progress: 0,
        status: "queued",
        width: dims?.width,
        height: dims?.height,
      });
    }
    setDrafts((prev) => [...prev, ...next]);
  };

  const uploadDrafts = () => {
    if (!canManage || drafts.length === 0) return;
    startTransition(async () => {
      for (let index = 0; index < drafts.length; index += 1) {
        const draft = drafts[index];
        if (!draft || draft.status === "success") continue;

        setDrafts((prev) =>
          prev.map((item, i) =>
            i === index ? { ...item, status: "uploading", progress: 10, error: undefined } : item,
          ),
        );

        const needsDestination =
          uploadCategory === "tours" ||
          uploadCategory === "hotels" ||
          uploadCategory === "transfers" ||
          uploadCategory === "packages" ||
          uploadCategory === "destinations";

        const presign = await createMediaPresignedUploadAction({
          originalFilename: draft.file.name,
          mimeType: draft.file.type,
          fileSize: draft.file.size,
          category: uploadCategory,
          destinationSlug: needsDestination ? uploadDestination : null,
          contentSlug: uploadContentSlug || null,
          contentTitle: uploadContentTitle || null,
          contentType: uploadCategory,
          mediaRole: uploadRole,
          altText: uploadAlt,
          description: uploadDescription,
          width: draft.width ?? null,
          height: draft.height ?? null,
        });

        if (!presign.ok) {
          setDrafts((prev) =>
            prev.map((item, i) =>
              i === index ? { ...item, status: "error", error: presign.error, progress: 0 } : item,
            ),
          );
          continue;
        }

        try {
          const put = await fetch(presign.upload.uploadUrl, {
            method: "PUT",
            headers: presign.upload.requiredHeaders,
            body: draft.file,
          });
          if (!put.ok) {
            throw new Error(`R2 upload failed with HTTP ${put.status}`);
          }

          setDrafts((prev) =>
            prev.map((item, i) => (i === index ? { ...item, progress: 80 } : item)),
          );

          const confirmed = await confirmMediaUploadAction({
            objectKey: presign.upload.objectKey,
            originalFilename: draft.file.name,
            mimeType: draft.file.type,
            fileSize: draft.file.size,
            category: uploadCategory,
            destinationSlug: needsDestination ? uploadDestination : null,
            contentSlug: uploadContentSlug || null,
            contentTitle: uploadContentTitle || null,
            contentType: uploadCategory,
            mediaRole: uploadRole,
            altText: uploadAlt,
            description: uploadDescription,
            width: draft.width ?? null,
            height: draft.height ?? null,
            replaceMediaId: replaceTargetId,
          });

          if (!confirmed.ok) {
            setDrafts((prev) =>
              prev.map((item, i) =>
                i === index
                  ? { ...item, status: "error", error: confirmed.error ?? "Confirm failed", progress: 0 }
                  : item,
              ),
            );
            continue;
          }

          setDrafts((prev) =>
            prev.map((item, i) =>
              i === index ? { ...item, status: "success", progress: 100 } : item,
            ),
          );

          if (confirmed.media) {
            setResult((prev) => ({
              ...prev,
              items: [
                confirmed.media!,
                ...prev.items.filter((item) => item.id !== confirmed.media!.id),
              ],
              total: prev.total + (replaceTargetId ? 0 : 1),
            }));
            setActiveId(confirmed.media.id);
            syncActiveMetadata(confirmed.media);
          }
        } catch (error) {
          const message =
            error instanceof Error ? error.message : "Upload failed unexpectedly.";
          setDrafts((prev) =>
            prev.map((item, i) =>
              i === index ? { ...item, status: "error", error: message, progress: 0 } : item,
            ),
          );
        }
      }

      setFeedback({ ok: true, text: "Upload queue finished." });
      setReplaceTargetId(null);
      refresh(1);
    });
  };

  const saveMetadata = () => {
    if (!activeItem || !canManage) return;
    startTransition(async () => {
      const response = await updateMediaMetadataAction({
        id: activeItem.id,
        altText: editAlt,
        description: editDescription,
        category: activeItem.category,
        destinationSlug: activeItem.destinationSlug,
        contentType: activeItem.contentType,
        contentSlug: activeItem.contentSlug,
        contentTitle: activeItem.contentTitle,
        mediaRole: activeItem.mediaRole,
        isPrimary: activeItem.isPrimary,
        sortOrder: activeItem.sortOrder,
      });
      setFeedback({
        ok: response.ok,
        text: response.message ?? response.error ?? "Update finished.",
      });
      if (response.ok && response.media) {
        setResult((prev) => ({
          ...prev,
          items: prev.items.map((item) =>
            item.id === response.media!.id ? response.media! : item,
          ),
        }));
      }
    });
  };

  const runDelete = () => {
    const ids = selectedIds.length > 0 ? selectedIds : activeId ? [activeId] : [];
    if (ids.length === 0) return;
    startTransition(async () => {
      const response = await deleteMediaAssetsAction({ ids, force: forceDelete });
      setFeedback({
        ok: response.ok,
        text: response.message ?? response.error ?? "Delete finished.",
      });
      if (response.ok) {
        setDeleteOpen(false);
        setForceDelete(false);
        setSelectedIds([]);
        refresh(result.page);
      }
    });
  };

  const copyText = async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setFeedback({ ok: true, text: `${label} copied.` });
    } catch {
      setFeedback({ ok: false, text: `Unable to copy ${label}.` });
    }
  };

  return (
    <div className="cms-media-page">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Media Gallery</h1>
          <p className="mt-1 text-sm text-slate-500">
            Central Cloudflare R2 media library for CMS content.
          </p>
        </div>
        <button
          type="button"
          disabled={!canManage}
          onClick={() => {
            setReplaceTargetId(null);
            setUploadOpen(true);
          }}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#161950] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1f2468] disabled:opacity-60"
        >
          <MaterialIcon name="upload" className="text-[16px]" />
          Upload media
        </button>
      </div>

      {migrationPending ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Media tables may not be applied yet. Run Migration 10 from{" "}
          <code className="font-mono text-xs">database-ngk.sql</code> in Supabase.
        </div>
      ) : null}

      {feedback ? (
        <div
          className={`rounded-xl border px-4 py-3 text-sm ${
            feedback.ok
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-rose-200 bg-rose-50 text-rose-800"
          }`}
        >
          {feedback.text}
        </div>
      ) : null}

      <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="cms-media-toolbar">
          <div className="min-w-[12rem] flex-1">
            <label htmlFor="media-search" className="mb-1 block text-xs font-medium text-slate-600">
              Search
            </label>
            <input
              id="media-search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filename or content title"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label htmlFor="media-category" className="mb-1 block text-xs font-medium text-slate-600">
              Category
            </label>
            <select
              id="media-category"
              value={category}
              onChange={(e) => setCategory(e.target.value as MediaCategory | "all")}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="all">All Media</option>
              {MEDIA_CATEGORIES.map((item) => (
                <option key={item} value={item}>
                  {categoryLabel(item)}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="media-destination"
              className="mb-1 block text-xs font-medium text-slate-600"
            >
              Destination
            </label>
            <select
              id="media-destination"
              value={destinationSlug}
              onChange={(e) => setDestinationSlug(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="all">All Destinations</option>
              {destinations.map((item) => (
                <option key={item.id} value={item.slug}>
                  {item.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="media-kind" className="mb-1 block text-xs font-medium text-slate-600">
              Type
            </label>
            <select
              id="media-kind"
              value={mediaKind}
              onChange={(e) => setMediaKind(e.target.value as "all" | "image")}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="all">All types</option>
              <option value="image">Images</option>
            </select>
          </div>

          <div>
            <label htmlFor="media-sort" className="mb-1 block text-xs font-medium text-slate-600">
              Sort
            </label>
            <select
              id="media-sort"
              value={sort}
              onChange={(e) => setSort(e.target.value as MediaSortOption)}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="newest">Newest</option>
              <option value="oldest">Oldest</option>
              <option value="filename_asc">Filename A–Z</option>
              <option value="filename_desc">Filename Z–A</option>
              <option value="size_asc">Smallest</option>
              <option value="size_desc">Largest</option>
            </select>
          </div>

          <div>
            <label htmlFor="media-after" className="mb-1 block text-xs font-medium text-slate-600">
              Uploaded after
            </label>
            <input
              id="media-after"
              type="date"
              value={uploadedAfter}
              onChange={(e) => setUploadedAfter(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <label className="mb-0.5 flex items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={unusedOnly}
              onChange={(e) => setUnusedOnly(e.target.checked)}
            />
            Unused / orphaned
          </label>

          <button
            type="button"
            onClick={() => refresh(1)}
            disabled={isPending}
            className="rounded-lg bg-slate-900 px-3 py-2 text-sm font-semibold text-white disabled:opacity-60"
          >
            Apply
          </button>
          <button
            type="button"
            onClick={clearFilters}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700"
          >
            Clear
          </button>
        </div>
      </section>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-slate-600">
          {result.total} item{result.total === 1 ? "" : "s"}
          {selectedIds.length > 0 ? ` · ${selectedIds.length} selected` : ""}
        </p>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setViewMode("grid")}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
              viewMode === "grid" ? "bg-blue-50 text-blue-700" : "text-slate-600"
            }`}
          >
            Grid
          </button>
          <button
            type="button"
            onClick={() => setViewMode("list")}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
              viewMode === "list" ? "bg-blue-50 text-blue-700" : "text-slate-600"
            }`}
          >
            List
          </button>
          <button
            type="button"
            disabled={selectedIds.length === 0 && !activeId}
            onClick={() => setDeleteOpen(true)}
            className="inline-flex items-center gap-1 rounded-lg border border-rose-200 px-3 py-1.5 text-xs font-semibold text-rose-700 disabled:opacity-50"
          >
            <MaterialIcon name="delete" className="text-[14px]" />
            Delete
          </button>
        </div>
      </div>

      <div className="cms-media-layout">
        <div>
          {result.items.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-white px-6 py-16 text-center">
              <MaterialIcon name="perm_media" className="text-[36px] text-slate-300" />
              <p className="mt-2 text-sm font-medium text-slate-700">No media found</p>
              <p className="mt-1 text-xs text-slate-500">
                Upload assets or clear filters to see results.
              </p>
            </div>
          ) : viewMode === "grid" ? (
            <div className="cms-media-grid">
              {result.items.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className="cms-media-card"
                  data-selected={activeId === item.id}
                  onClick={() => {
                    setActiveId(item.id);
                    syncActiveMetadata(item);
                  }}
                >
                  <div className="absolute start-2 top-2 z-10">
                    <input
                      type="checkbox"
                      checked={selectedIds.includes(item.id)}
                      onChange={() => toggleSelected(item.id)}
                      onClick={(e) => e.stopPropagation()}
                      aria-label={`Select ${item.originalFilename}`}
                    />
                  </div>
                  <div className="cms-media-card-thumb">
                    <Image
                      src={item.publicUrl}
                      alt={item.altText || item.originalFilename}
                      width={320}
                      height={240}
                      className="h-full w-full object-cover"
                      unoptimized
                    />
                  </div>
                  <div className="space-y-1 p-3 text-start">
                    <p className="truncate text-xs font-semibold text-slate-900">
                      {item.originalFilename}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {categoryLabel(item.category)}
                      {item.destinationName ? ` · ${item.destinationName}` : ""}
                    </p>
                    <p className="text-[11px] text-slate-500">{formatBytes(item.fileSize)}</p>
                  </div>
                </button>
              ))}
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
              <table className="min-w-full text-start text-sm">
                <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-3 py-2">Select</th>
                    <th className="px-3 py-2">File</th>
                    <th className="px-3 py-2">Type</th>
                    <th className="px-3 py-2">Size</th>
                    <th className="px-3 py-2">Destination</th>
                    <th className="px-3 py-2">Category</th>
                    <th className="px-3 py-2">Uploaded</th>
                  </tr>
                </thead>
                <tbody>
                  {result.items.map((item) => (
                    <tr
                      key={item.id}
                      className={`cursor-pointer border-t border-slate-100 ${
                        activeId === item.id ? "bg-blue-50/50" : "hover:bg-slate-50"
                      }`}
                      onClick={() => {
                        setActiveId(item.id);
                        syncActiveMetadata(item);
                      }}
                    >
                      <td className="px-3 py-2">
                        <input
                          type="checkbox"
                          checked={selectedIds.includes(item.id)}
                          onChange={() => toggleSelected(item.id)}
                          onClick={(e) => e.stopPropagation()}
                          aria-label={`Select ${item.originalFilename}`}
                        />
                      </td>
                      <td className="px-3 py-2 font-medium text-slate-900">
                        {item.originalFilename}
                      </td>
                      <td className="px-3 py-2 text-slate-600">{item.mimeType}</td>
                      <td className="px-3 py-2 text-slate-600">{formatBytes(item.fileSize)}</td>
                      <td className="px-3 py-2 text-slate-600">
                        {item.destinationName ?? "—"}
                      </td>
                      <td className="px-3 py-2 text-slate-600">
                        {categoryLabel(item.category)}
                      </td>
                      <td className="px-3 py-2 text-slate-600">
                        {new Date(item.createdAt).toLocaleDateString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {result.totalPages > 1 ? (
            <div className="mt-4 flex items-center justify-center gap-2">
              <button
                type="button"
                disabled={result.page <= 1 || isPending}
                onClick={() => refresh(result.page - 1)}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm disabled:opacity-50"
              >
                Previous
              </button>
              <span className="text-sm text-slate-600">
                Page {result.page} of {result.totalPages}
              </span>
              <button
                type="button"
                disabled={result.page >= result.totalPages || isPending}
                onClick={() => refresh(result.page + 1)}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm disabled:opacity-50"
              >
                Next
              </button>
            </div>
          ) : null}
        </div>

        <aside className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          {activeItem ? (
            <div className="space-y-3">
              <div className="overflow-hidden rounded-lg border border-slate-200 bg-slate-50">
                <Image
                  src={activeItem.publicUrl}
                  alt={activeItem.altText || activeItem.originalFilename}
                  width={640}
                  height={480}
                  className="h-auto w-full object-contain"
                  unoptimized
                />
              </div>
              <h2 className="text-sm font-semibold text-slate-900">
                {activeItem.originalFilename}
              </h2>
              <dl className="space-y-2 text-xs text-slate-600">
                <div>
                  <dt className="font-semibold text-slate-500">Object key</dt>
                  <dd className="break-all">{activeItem.objectKey}</dd>
                </div>
                <div>
                  <dt className="font-semibold text-slate-500">Public URL</dt>
                  <dd className="break-all">{activeItem.publicUrl}</dd>
                </div>
                <div>
                  <dt className="font-semibold text-slate-500">Details</dt>
                  <dd>
                    {activeItem.mimeType} · {formatBytes(activeItem.fileSize)}
                    {activeItem.width && activeItem.height
                      ? ` · ${activeItem.width}×${activeItem.height}`
                      : ""}
                  </dd>
                </div>
                <div>
                  <dt className="font-semibold text-slate-500">Association</dt>
                  <dd>
                    {categoryLabel(activeItem.category)}
                    {activeItem.destinationName ? ` · ${activeItem.destinationName}` : ""}
                    {activeItem.contentTitle ? ` · ${activeItem.contentTitle}` : ""}
                    {activeItem.isReferenced ? " · In use" : " · Unused"}
                  </dd>
                </div>
              </dl>

              <div>
                <label htmlFor="edit-alt" className="mb-1 block text-xs font-medium text-slate-700">
                  Alt text
                </label>
                <input
                  id="edit-alt"
                  value={editAlt}
                  onChange={(e) => setEditAlt(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label
                  htmlFor="edit-description"
                  className="mb-1 block text-xs font-medium text-slate-700"
                >
                  Description
                </label>
                <textarea
                  id="edit-description"
                  value={editDescription}
                  onChange={(e) => setEditDescription(e.target.value)}
                  rows={3}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => copyText(activeItem.publicUrl, "Public URL")}
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold"
                >
                  Copy URL
                </button>
                <button
                  type="button"
                  onClick={() => copyText(activeItem.objectKey, "Object key")}
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold"
                >
                  Copy key
                </button>
                <a
                  href={activeItem.publicUrl}
                  download={activeItem.originalFilename}
                  target="_blank"
                  rel="noreferrer"
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold"
                >
                  Download
                </a>
                <button
                  type="button"
                  onClick={saveMetadata}
                  disabled={!canManage || isPending}
                  className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-60"
                >
                  Save metadata
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setReplaceTargetId(activeItem.id);
                    setUploadCategory(activeItem.category);
                    setUploadDestination(activeItem.destinationSlug ?? "");
                    setUploadContentSlug(activeItem.contentSlug ?? "");
                    setUploadRole(activeItem.mediaRole);
                    setUploadOpen(true);
                  }}
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold"
                >
                  Replace image
                </button>
              </div>
            </div>
          ) : (
            <p className="text-sm text-slate-500">Select a media item to view details.</p>
          )}
        </aside>
      </div>

      <Modal open={uploadOpen} onClose={() => setUploadOpen(false)} labelledBy="upload-title">
        <div className="max-h-[90vh] w-[min(40rem,92vw)] overflow-y-auto rounded-xl bg-white p-5 shadow-xl">
          <h2 id="upload-title" className="text-lg font-semibold text-slate-900">
            {replaceTargetId ? "Replace media" : "Upload media"}
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            Files upload directly to Cloudflare R2 via short-lived presigned URLs.
          </p>

          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium" htmlFor="upload-category">
                Service category
              </label>
              <select
                id="upload-category"
                value={uploadCategory}
                onChange={(e) => setUploadCategory(e.target.value as MediaCategory)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                {MEDIA_CATEGORIES.map((item) => (
                  <option key={item} value={item}>
                    {categoryLabel(item)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium" htmlFor="upload-destination">
                Destination
              </label>
              <select
                id="upload-destination"
                value={uploadDestination}
                onChange={(e) => setUploadDestination(e.target.value)}
                disabled={
                  uploadCategory === "branding" ||
                  uploadCategory === "banners" ||
                  uploadCategory === "other"
                }
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50"
              >
                <option value="">None</option>
                {destinations.map((item) => (
                  <option key={item.id} value={item.slug}>
                    {item.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium" htmlFor="upload-content-slug">
                Content slug
              </label>
              <input
                id="upload-content-slug"
                value={uploadContentSlug}
                onChange={(e) => setUploadContentSlug(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                placeholder="burj-khalifa-tour"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium" htmlFor="upload-role">
                Media role
              </label>
              <select
                id="upload-role"
                value={uploadRole}
                onChange={(e) => setUploadRole(e.target.value as MediaRole)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                {MEDIA_ROLES.map((role) => (
                  <option key={role} value={role}>
                    {role}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium" htmlFor="upload-content-title">
                Associated content title
              </label>
              <input
                id="upload-content-title"
                value={uploadContentTitle}
                onChange={(e) => setUploadContentTitle(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium" htmlFor="upload-alt">
                Alt text
              </label>
              <input
                id="upload-alt"
                value={uploadAlt}
                onChange={(e) => setUploadAlt(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium" htmlFor="upload-description">
                Description
              </label>
              <input
                id="upload-description"
                value={uploadDescription}
                onChange={(e) => setUploadDescription(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div
            className="cms-media-dropzone mt-4"
            data-active={dropActive}
            onDragEnter={(e) => {
              e.preventDefault();
              setDropActive(true);
            }}
            onDragOver={(e) => e.preventDefault()}
            onDragLeave={() => setDropActive(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDropActive(false);
              void queueFiles(e.dataTransfer.files);
            }}
          >
            <MaterialIcon name="cloud_upload" className="text-[28px] text-slate-400" />
            <p className="mt-2 text-sm font-medium text-slate-700">
              Drag and drop files here, or choose files
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Max {formatBytes(maxUploadBytes)}. Allowed: {allowedMimeTypes.join(", ")}
            </p>
            <label className="mt-3 inline-flex cursor-pointer rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700">
              Choose files
              <input
                type="file"
                multiple={!replaceTargetId}
                accept={allowedMimeTypes.join(",")}
                className="sr-only"
                onChange={(e) => {
                  if (e.target.files) void queueFiles(e.target.files);
                }}
              />
            </label>
          </div>

          {drafts.length > 0 ? (
            <ul className="mt-4 space-y-2">
              {drafts.map((draft, index) => (
                <li
                  key={`${draft.file.name}-${index}`}
                  className="rounded-lg border border-slate-200 px-3 py-2 text-sm"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-medium">{draft.file.name}</span>
                    <span className="text-xs text-slate-500">{draft.status}</span>
                  </div>
                  <div className="mt-2 h-1.5 overflow-hidden rounded bg-slate-100">
                    <div
                      className="h-full bg-blue-600 transition-all"
                      style={{ width: `${draft.progress}%` }}
                    />
                  </div>
                  {draft.error ? (
                    <p className="mt-1 text-xs text-rose-600">{draft.error}</p>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : null}

          <div className="mt-4 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setUploadOpen(false);
                setDrafts([]);
                setReplaceTargetId(null);
              }}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold"
            >
              Close
            </button>
            <button
              type="button"
              disabled={!canManage || drafts.length === 0 || isPending}
              onClick={uploadDrafts}
              className="rounded-lg bg-[#161950] px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
            >
              {isPending ? "Uploading…" : "Start upload"}
            </button>
          </div>
        </div>
      </Modal>

      <Modal open={deleteOpen} onClose={() => setDeleteOpen(false)} labelledBy="delete-title">
        <div className="w-[min(28rem,92vw)] rounded-xl bg-white p-5 shadow-xl">
          <h2 id="delete-title" className="text-lg font-semibold text-slate-900">
            Delete media
          </h2>
          <p className="mt-2 text-sm text-slate-600">
            Database records are removed first. R2 objects are deleted only after a successful
            database delete. Referenced media requires an explicit force confirmation.
          </p>
          <label className="mt-4 flex items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={forceDelete}
              onChange={(e) => setForceDelete(e.target.checked)}
            />
            Force delete even if associated with content
          </label>
          <div className="mt-4 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setDeleteOpen(false)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={runDelete}
              disabled={isPending}
              className="rounded-lg bg-rose-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
            >
              Confirm delete
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
