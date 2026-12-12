"use client";

import Image from "next/image";
import { useEffect, useState, useTransition } from "react";
import {
  confirmMediaUploadAction,
  createMediaPresignedUploadAction,
  searchMediaAssetsAction,
} from "@/app/cmsadmin/dashboard/settings/media-gallery/actions";
import { MaterialIcon } from "@/components/ui/MaterialIcon";
import { Modal } from "@/components/ui/Modal";
import {
  MEDIA_CATEGORIES,
  type CmsDestination,
  type MediaAsset,
  type MediaCategory,
  type MediaRole,
} from "@/types/media";
import "@/styles/pages/cms/media.css";

export type MediaPickerSelection =
  | { mode: "single"; media: MediaAsset | null }
  | { mode: "multiple"; media: MediaAsset[] };

type MediaPickerProps = {
  open: boolean;
  onClose: () => void;
  onSelect: (selection: MediaPickerSelection) => void;
  mode?: "single" | "multiple";
  title?: string;
  initialCategory?: MediaCategory | "all";
  uploadCategory?: MediaCategory;
  /** Prefill for the upload destination dropdown only — does not mutate parent records. */
  uploadDestinationSlug?: string | null;
  uploadContentSlug?: string | null;
  uploadContentTitle?: string | null;
  uploadMediaRole?: MediaRole;
  /** Active CMS destinations for the upload Destination dropdown (Media Gallery style). */
  destinations?: CmsDestination[];
  selectedIds?: string[];
  maxUploadBytes?: number;
  allowedMimeTypes?: string[];
};

const DEFAULT_MIME = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/svg+xml",
];

function uploadCategoryRequiresDestination(category: MediaCategory): boolean {
  return (
    category === "tours" ||
    category === "hotels" ||
    category === "transfers" ||
    category === "packages" ||
    category === "destinations"
  );
}

type MediaPickerDialogProps = Omit<MediaPickerProps, "open">;

function MediaPickerDialog({
  onClose,
  onSelect,
  mode = "single",
  title = "Select media",
  initialCategory = "all",
  uploadCategory = "other",
  uploadDestinationSlug = null,
  uploadContentSlug = null,
  uploadContentTitle = null,
  uploadMediaRole = "gallery",
  destinations = [],
  selectedIds = [],
  maxUploadBytes = 10 * 1024 * 1024,
  allowedMimeTypes = DEFAULT_MIME,
}: MediaPickerDialogProps) {
  const needsUploadDestination = uploadCategoryRequiresDestination(uploadCategory);
  const [items, setItems] = useState<MediaAsset[]>([]);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState<MediaCategory | "all">(initialCategory);
  const [selected, setSelected] = useState<string[]>(selectedIds);
  const [destinationSlug, setDestinationSlug] = useState(
    () => uploadDestinationSlug?.trim() ?? "",
  );
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    let cancelled = false;
    startTransition(async () => {
      const response = await searchMediaAssetsAction({
        page: 1,
        pageSize: 48,
        category,
        search,
        sort: "newest",
      });
      if (cancelled) return;
      if (!response.ok) {
        setError(response.error);
        setItems([]);
        return;
      }
      setError(null);
      setItems(response.result.items);
    });
    return () => {
      cancelled = true;
    };
  }, [category, search, startTransition]);

  const toggle = (id: string) => {
    if (mode === "single") {
      setSelected([id]);
      return;
    }
    setSelected((prev) =>
      prev.includes(id) ? prev.filter((value) => value !== id) : [...prev, id],
    );
  };

  const confirmSelection = () => {
    const selectedMedia = items.filter((item) => selected.includes(item.id));
    if (mode === "single") {
      onSelect({ mode: "single", media: selectedMedia[0] ?? null });
    } else {
      onSelect({ mode: "multiple", media: selectedMedia });
    }
    onClose();
  };

  const handleUpload = (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;

    const selectedDestination = destinationSlug.trim();
    if (needsUploadDestination && !selectedDestination) {
      setError("Select a destination before uploading media for this category.");
      return;
    }

    const files = Array.from(fileList);
    startTransition(async () => {
      for (const file of files) {
        if (!allowedMimeTypes.includes(file.type)) {
          setError(`Unsupported type: ${file.name}`);
          continue;
        }
        if (file.size > maxUploadBytes) {
          setError(`${file.name} exceeds the upload size limit.`);
          continue;
        }

        const destinationForUpload = needsUploadDestination
          ? selectedDestination
          : null;

        const presign = await createMediaPresignedUploadAction({
          originalFilename: file.name,
          mimeType: file.type,
          fileSize: file.size,
          category: uploadCategory,
          destinationSlug: destinationForUpload,
          contentSlug: uploadContentSlug,
          contentTitle: uploadContentTitle,
          contentType: uploadCategory,
          mediaRole: uploadMediaRole,
        });
        if (!presign.ok) {
          setError(presign.error);
          continue;
        }

        try {
          const put = await fetch(presign.upload.uploadUrl, {
            method: "PUT",
            headers: presign.upload.requiredHeaders,
            body: file,
          });
          if (!put.ok) {
            setError(`Upload failed for ${file.name}`);
            continue;
          }
        } catch {
          setError(`Upload failed for ${file.name}`);
          continue;
        }

        const confirmed = await confirmMediaUploadAction({
          objectKey: presign.upload.objectKey,
          originalFilename: file.name,
          mimeType: file.type,
          fileSize: file.size,
          category: uploadCategory,
          destinationSlug: destinationForUpload,
          contentSlug: uploadContentSlug,
          contentTitle: uploadContentTitle,
          contentType: uploadCategory,
          mediaRole: uploadMediaRole,
        });

        if (!confirmed.ok || !confirmed.media) {
          setError(confirmed.error ?? "Failed to save uploaded media.");
          continue;
        }

        setItems((prev) => [confirmed.media!, ...prev]);
        if (mode === "single") {
          setSelected([confirmed.media.id]);
        } else {
          setSelected((prev) => [...prev, confirmed.media!.id]);
        }
      }
    });
  };

  return (
    <Modal open onClose={onClose} labelledBy="media-picker-title">
      <div className="flex max-h-[90vh] w-[min(48rem,94vw)] flex-col overflow-hidden rounded-xl bg-white shadow-xl">
        <div className="border-b border-slate-200 px-5 py-4">
          <h2 id="media-picker-title" className="text-lg font-semibold text-slate-900">
            {title}
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            Choose existing gallery media or upload a new asset to R2.
          </p>
        </div>

        <div className="space-y-3 border-b border-slate-200 px-5 py-3">
          <div className="flex flex-wrap gap-2">
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search filename or content"
              className="min-w-[12rem] flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as MediaCategory | "all")}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              aria-label="Browse media category"
            >
              <option value="all">All Media</option>
              {MEDIA_CATEGORIES.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
            {needsUploadDestination ? (
              <div className="min-w-[10rem]">
                <label className="sr-only" htmlFor="media-picker-upload-destination">
                  Destination
                </label>
                <select
                  id="media-picker-upload-destination"
                  value={destinationSlug}
                  onChange={(e) => setDestinationSlug(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="">Select destination</option>
                  {destinations.map((item) => (
                    <option key={item.id} value={item.slug}>
                      {item.name}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700">
              <MaterialIcon name="upload" className="text-[16px]" />
              Upload
              <input
                type="file"
                accept={allowedMimeTypes.join(",")}
                multiple={mode === "multiple"}
                className="sr-only"
                onChange={(e) => handleUpload(e.target.files)}
              />
            </label>
          </div>
          {needsUploadDestination ? (
            <p className="text-[11px] text-slate-500">
              Destination applies only to new uploads (R2 folder and media metadata). It does
              not change the parent record&apos;s destination assignment.
            </p>
          ) : null}
          {error ? <p className="text-xs text-rose-600">{error}</p> : null}
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4">
          {isPending && items.length === 0 ? (
            <p className="text-sm text-slate-500">Loading media…</p>
          ) : items.length === 0 ? (
            <p className="text-sm text-slate-500">No media found.</p>
          ) : (
            <div className="cms-media-picker-grid">
              {items.map((item) => {
                const isSelected = selected.includes(item.id);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => toggle(item.id)}
                    className={`overflow-hidden rounded-lg border text-start ${
                      isSelected ? "border-blue-500 ring-1 ring-blue-500" : "border-slate-200"
                    }`}
                  >
                    <div className="aspect-square bg-slate-50">
                      <Image
                        src={item.publicUrl}
                        alt={item.altText || item.originalFilename}
                        width={160}
                        height={160}
                        className="h-full w-full object-cover"
                        unoptimized
                      />
                    </div>
                    <p className="truncate px-2 py-1.5 text-[11px] font-medium text-slate-700">
                      {item.originalFilename}
                    </p>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-slate-200 px-5 py-4">
          <p className="text-xs text-slate-500">
            {selected.length} selected
            {mode === "multiple" ? " (multi-select)" : ""}
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={confirmSelection}
              disabled={selected.length === 0}
              className="rounded-lg bg-[#161950] px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
            >
              Use selected
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}

/**
 * Reusable CMS media picker for selecting existing R2 assets or uploading new ones.
 * Parent forms receive media IDs / object keys / public URLs via onSelect.
 */
export function MediaPicker(props: MediaPickerProps) {
  if (!props.open) return null;
  return <MediaPickerDialog {...props} />;
}
