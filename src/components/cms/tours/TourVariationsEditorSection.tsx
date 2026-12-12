"use client";

import Image from "next/image";
import { useState } from "react";
import { LanguageTabs } from "@/components/cms/LanguageTabs";
import { MediaPicker, type MediaPickerSelection } from "@/components/cms/MediaPicker";
import { MaterialIcon } from "@/components/ui/MaterialIcon";
import { TOUR_VARIATION_TRANSLATION_REGISTRY } from "@/lib/cms/tours-content-validation";
import { setTranslationField } from "@/lib/i18n/translations";
import { toKebabSlug } from "@/lib/media/object-keys";
import type { CmsTourVariation } from "@/types/cms-tours";
import type { PublicLanguage } from "@/types/locales";

type Props = {
  variations: CmsTourVariation[];
  languages: PublicLanguage[];
  disabled: boolean;
  onChange: (next: CmsTourVariation[]) => void;
};

function normalizeDefaults(list: CmsTourVariation[]): CmsTourVariation[] {
  let defaultAssigned = false;
  const normalized = list.map((item, idx) => {
    const isDefault = item.isActive && !defaultAssigned && item.isDefault;
    if (isDefault) defaultAssigned = true;
    return {
      ...item,
      isDefault,
      sortOrder: (idx + 1) * 10,
    };
  });

  if (!defaultAssigned) {
    const firstActive = normalized.findIndex((item) => item.isActive);
    if (firstActive !== -1) {
      normalized[firstActive] = { ...normalized[firstActive], isDefault: true };
    }
  }
  return normalized;
}

export function TourVariationsEditorSection({
  variations,
  languages,
  disabled,
  onChange,
}: Props) {
  const [pickerForIndex, setPickerForIndex] = useState<number | null>(null);

  const addVariation = () => {
    const nextNum = variations.length + 1;
    const newItem: CmsTourVariation = {
      id: null,
      slug: "",
      name: "",
      description: "",
      mediaAssetId: null,
      sortOrder: nextNum * 10,
      isActive: true,
      isDefault: variations.every((v) => !v.isActive || !v.isDefault),
      translations: {},
      objectKey: "",
      originalFilename: "",
      publicUrl: "",
    };
    onChange(normalizeDefaults([...variations, newItem]));
  };

  const updateAt = (
    index: number,
    updater: (current: CmsTourVariation) => CmsTourVariation,
  ) => {
    const next = variations.map((item, idx) => (idx === index ? updater(item) : item));
    onChange(normalizeDefaults(next));
  };

  const setDefaultAt = (index: number) => {
    const target = variations[index];
    if (!target || !target.isActive) return;
    onChange(
      variations.map((item, idx) => ({
        ...item,
        isDefault: idx === index,
      })),
    );
  };

  const moveAt = (index: number, dir: -1 | 1) => {
    const target = index + dir;
    if (target < 0 || target >= variations.length) return;
    const copy = [...variations];
    const [moved] = copy.splice(index, 1);
    copy.splice(target, 0, moved);
    onChange(normalizeDefaults(copy));
  };

  const removeAt = (index: number) => {
    const target = variations[index];
    if (!target) return;
    const label = target.name.trim() || `Variation #${index + 1}`;
    const confirmed = window.confirm(
      `Delete variation “${label}”? This removes it from the tour when you save.`,
    );
    if (!confirmed) return;
    const next = variations.filter((_, idx) => idx !== index);
    onChange(normalizeDefaults(next));
  };

  const handleMediaSelect = (selection: MediaPickerSelection) => {
    if (pickerForIndex === null) return;
    const first =
      selection.mode === "single" ? selection.media : selection.media[0] ?? null;
    if (first) {
      updateAt(pickerForIndex, (current) => ({
        ...current,
        mediaAssetId: first.id,
        objectKey: first.objectKey,
        originalFilename: first.originalFilename,
        publicUrl: first.publicUrl,
      }));
    }
    setPickerForIndex(null);
  };

  return (
    <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Tour Variations</h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Define optional custom purchasable options for this tour (e.g. Regular Pass,
            Fast Track Pass, VIP Pass, Private Experience). Names are completely
            user-defined; parent tour content remains shared across all variations.
          </p>
        </div>
        <button
          type="button"
          disabled={disabled || variations.length >= 30}
          onClick={addVariation}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
        >
          <MaterialIcon name="add" className="!text-[16px]" />
          Add Variation
        </button>
      </div>

      {variations.length === 0 ? (
        <div className="rounded-lg border border-dashed border-slate-200 px-4 py-6 text-center text-xs text-slate-500">
          No variations configured. The tour will display as a single standard offering on
          the storefront until you add variations.
        </div>
      ) : (
        <div className="space-y-4">
          {variations.map((variation, idx) => (
            <div
              key={variation.id ?? `new-var-${idx}`}
              className={`space-y-3 rounded-lg border p-4 ${
                variation.isActive
                  ? "border-slate-200 bg-white"
                  : "border-slate-200 bg-slate-50/70 opacity-85"
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Variation #{idx + 1}
                  </span>
                  {variation.isDefault && variation.isActive ? (
                    <span className="rounded bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-700">
                      Default
                    </span>
                  ) : (
                    <button
                      type="button"
                      disabled={disabled || !variation.isActive}
                      onClick={() => setDefaultAt(idx)}
                      className="rounded border border-slate-200 px-2 py-0.5 text-[11px] font-medium text-slate-600 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      Set as Default
                    </button>
                  )}

                  <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-slate-700">
                    <input
                      type="checkbox"
                      checked={variation.isActive}
                      disabled={disabled}
                      onChange={(event) =>
                        updateAt(idx, (current) => ({
                          ...current,
                          isActive: event.target.checked,
                          isDefault: event.target.checked ? current.isDefault : false,
                        }))
                      }
                    />
                    Active
                  </label>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={disabled || idx === 0}
                    aria-label="Move variation up"
                    onClick={() => moveAt(idx, -1)}
                    className="rounded border border-slate-200 px-2 py-0.5 text-xs text-slate-600 disabled:opacity-40"
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    disabled={disabled || idx === variations.length - 1}
                    aria-label="Move variation down"
                    onClick={() => moveAt(idx, 1)}
                    className="rounded border border-slate-200 px-2 py-0.5 text-xs text-slate-600 disabled:opacity-40"
                  >
                    ↓
                  </button>
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => removeAt(idx)}
                    className="rounded border border-rose-200 px-2 py-0.5 text-xs font-medium text-rose-700 hover:bg-rose-50"
                  >
                    Delete
                  </button>
                </div>
              </div>

              <div className="grid gap-3 md:grid-cols-2">
                <label className="block text-xs">
                  <span className="mb-1 block font-medium text-slate-600">
                    Slug (unique per tour)
                  </span>
                  <input
                    value={variation.slug}
                    disabled={disabled}
                    onChange={(event) =>
                      updateAt(idx, (current) => ({
                        ...current,
                        slug: event.target.value,
                      }))
                    }
                    onBlur={() =>
                      updateAt(idx, (current) => ({
                        ...current,
                        slug: toKebabSlug(current.slug || current.name, 100),
                      }))
                    }
                    placeholder="auto-generated-from-name"
                    className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
                  />
                </label>

                <div className="flex items-center gap-3">
                  <div className="relative h-14 w-20 shrink-0 overflow-hidden rounded-md border border-slate-200 bg-slate-100">
                    {variation.publicUrl ? (
                      <Image
                        src={variation.publicUrl}
                        alt={variation.name || "Variation thumbnail"}
                        fill
                        sizes="80px"
                        className="object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-[10px] text-slate-400">
                        Parent img
                      </div>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() => setPickerForIndex(idx)}
                      className="rounded border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      {variation.mediaAssetId ? "Change Thumbnail" : "Select Thumbnail"}
                    </button>
                    {variation.mediaAssetId ? (
                      <button
                        type="button"
                        disabled={disabled}
                        onClick={() =>
                          updateAt(idx, (current) => ({
                            ...current,
                            mediaAssetId: null,
                            objectKey: "",
                            originalFilename: "",
                            publicUrl: "",
                          }))
                        }
                        className="rounded border border-slate-200 px-2 py-1 text-xs text-slate-500 hover:bg-slate-50"
                      >
                        Clear
                      </button>
                    ) : null}
                  </div>
                </div>
              </div>

              <LanguageTabs
                languages={languages}
                registry={TOUR_VARIATION_TRANSLATION_REGISTRY}
                englishValues={{
                  name: variation.name,
                  description: variation.description,
                }}
                translations={variation.translations}
                disabled={disabled}
                onEnglishChange={(field, value) =>
                  updateAt(idx, (current) => {
                    const str = String(value ?? "");
                    if (field === "name") {
                      return {
                        ...current,
                        name: str,
                        slug: current.slug || toKebabSlug(str, 100),
                      };
                    }
                    return { ...current, description: str };
                  })
                }
                onTranslationChange={(locale, field, value) =>
                  updateAt(idx, (current) => ({
                    ...current,
                    translations: setTranslationField(
                      current.translations,
                      locale,
                      field,
                      String(value ?? ""),
                    ),
                  }))
                }
                renderField={({ field, locale, value, onChange: onFieldChange, disabled: fieldDisabled }) =>
                  field.input === "textarea" ? (
                    <label className="block text-xs">
                      <span className="mb-1 block font-medium text-slate-600">
                        {field.label} ({locale.toUpperCase()})
                      </span>
                      <textarea
                        rows={2}
                        value={typeof value === "string" ? value : ""}
                        onChange={(event) => onFieldChange(event.target.value)}
                        maxLength={field.maxLength ?? 2000}
                        disabled={fieldDisabled}
                        className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
                        placeholder={
                          locale === "en"
                            ? "Optional variation-specific details"
                            : "Optional — falls back to English"
                        }
                      />
                    </label>
                  ) : (
                    <label className="block text-xs">
                      <span className="mb-1 block font-medium text-slate-600">
                        {field.label} ({locale.toUpperCase()}){" "}
                        {locale === "en" ? <span className="text-rose-600">*</span> : null}
                      </span>
                      <input
                        value={typeof value === "string" ? value : ""}
                        onChange={(event) => onFieldChange(event.target.value)}
                        maxLength={field.maxLength ?? 120}
                        disabled={fieldDisabled}
                        className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
                        placeholder={
                          locale === "en"
                            ? "e.g. Regular Pass, Fast Track Pass, VIP Experience"
                            : "Optional — falls back to English"
                        }
                      />
                    </label>
                  )
                }
              />
            </div>
          ))}
        </div>
      )}

      <MediaPicker
        open={pickerForIndex !== null}
        onClose={() => setPickerForIndex(null)}
        onSelect={handleMediaSelect}
        mode="single"
        title="Select Variation Thumbnail"
      />
    </section>
  );
}
