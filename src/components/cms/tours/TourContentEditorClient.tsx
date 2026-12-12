"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import {
  saveCmsTourAction,
  setCmsTourStatusAction,
} from "@/app/cmsadmin/dashboard/content/tours/actions";
import { LanguageTabs } from "@/components/cms/LanguageTabs";
import { MediaPicker, type MediaPickerSelection } from "@/components/cms/MediaPicker";
import { TourVariantGroupSection } from "@/components/cms/tours/TourVariantGroupSection";
import { MaterialIcon } from "@/components/ui/MaterialIcon";
import {
  TOUR_CONTENT_TRANSLATION_REGISTRY,
  TOUR_ITINERARY_DAY_TRANSLATION_REGISTRY,
  TOUR_MEDIA_TRANSLATION_REGISTRY,
  TOUR_PRICE_CARD_TRANSLATION_REGISTRY,
  validateTourCanPublish,
} from "@/lib/cms/tours-content-validation";
import { setTranslationField } from "@/lib/i18n/translations";
import {
  TOUR_DURATION_UNITS,
  TOUR_DURATION_UNIT_LABELS,
  type CmsTourEditorRecord,
  type CmsTourItineraryDay,
  type CmsTourMediaItem,
  type CmsTourVariantPickerOption,
  type TourDurationUnit,
  type TourPublicationStatus,
} from "@/types/cms-tours";
import type { PublicLanguage } from "@/types/locales";
import type { CmsDestination } from "@/types/media";
import {
  SERVICE_FEATURE_KINDS,
  SERVICE_FEATURE_KIND_LABELS,
  type TourMasterDataBundle,
} from "@/types/tours-master";

type Props = {
  initialTour: CmsTourEditorRecord;
  masterData: TourMasterDataBundle;
  destinations: CmsDestination[];
  languages: PublicLanguage[];
  migrationPending: boolean;
  availableToursForVariants?: CmsTourVariantPickerOption[];
  variantGroupMigrationPending?: boolean;
};

type FeedbackState = {
  ok: boolean;
  message: string;
} | null;

function linesToArray(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

function arrayToLines(value: unknown): string {
  if (!Array.isArray(value)) return "";
  return value.filter((item): item is string => typeof item === "string").join("\n");
}

function toggleOrderedId(list: string[], id: string): string[] {
  return list.includes(id) ? list.filter((item) => item !== id) : [...list, id];
}

export function TourContentEditorClient({
  initialTour,
  masterData,
  destinations,
  languages,
  migrationPending,
  availableToursForVariants = [],
  variantGroupMigrationPending = false,
}: Props) {
  const router = useRouter();
  const [tour, setTour] = useState<CmsTourEditorRecord>(initialTour);
  const [durationInput, setDurationInput] = useState<string>(
    initialTour.durationValue != null ? String(initialTour.durationValue) : "",
  );
  const [mediaPickerOpen, setMediaPickerOpen] = useState(false);
  const [feedback, setFeedback] = useState<FeedbackState>(null);
  const [isPending, startTransition] = useTransition();

  const featuresByKind = useMemo(() => {
    return {
      inclusion: masterData.features.filter((f) => f.kind === "inclusion"),
      exclusion: masterData.features.filter((f) => f.kind === "exclusion"),
      amenity: masterData.features.filter((f) => f.kind === "amenity"),
    };
  }, [masterData.features]);

  const primaryDestinationSlug = useMemo(
    () =>
      destinations.find((destination) => destination.id === tour.destinationId)?.slug ??
      null,
    [destinations, tour.destinationId],
  );

  const englishContentValues = useMemo(
    () => ({
      title: tour.title,
      short_description: tour.shortDescription,
      full_description: tour.fullDescription,
      highlights: tour.highlights,
      important_info: tour.importantInfo,
      additional_info: tour.additionalInfo,
      seo_title: tour.seoTitle,
      seo_description: tour.seoDescription,
      price_badge_text: tour.priceBadgeText,
      price_tooltip: tour.priceTooltip,
    }),
    [tour],
  );

  const handleEnglishFieldChange = (field: string, value: unknown) => {
    setTour((prev) => {
      switch (field) {
        case "title":
          return { ...prev, title: String(value ?? "") };
        case "short_description":
          return { ...prev, shortDescription: String(value ?? "") };
        case "full_description":
          return { ...prev, fullDescription: String(value ?? "") };
        case "highlights":
          return {
            ...prev,
            highlights: Array.isArray(value)
              ? value.map((v) => String(v))
              : linesToArray(String(value ?? "")),
          };
        case "important_info":
          return { ...prev, importantInfo: String(value ?? "") };
        case "additional_info":
          return { ...prev, additionalInfo: String(value ?? "") };
        case "seo_title":
          return { ...prev, seoTitle: String(value ?? "") };
        case "seo_description":
          return { ...prev, seoDescription: String(value ?? "") };
        case "price_badge_text":
          return { ...prev, priceBadgeText: String(value ?? "") };
        case "price_tooltip":
          return { ...prev, priceTooltip: String(value ?? "") };
        default:
          return prev;
      }
    });
  };

  const handleTranslationChange = (locale: string, field: string, value: unknown) => {
    setTour((prev) => ({
      ...prev,
      translations: setTranslationField(prev.translations, locale, field, value),
    }));
  };

  const handlePrimaryDestinationChange = (nextDestId: string) => {
    const normalized = nextDestId || null;
    setTour((prev) => ({
      ...prev,
      destinationId: normalized,
      // Keep primary and additional destinations strictly disjoint
      additionalDestinationIds: normalized
        ? prev.additionalDestinationIds.filter((id) => id !== normalized)
        : prev.additionalDestinationIds,
    }));
  };

  // Itinerary handlers
  const addItineraryDay = () => {
    setTour((prev) => {
      const nextNum = prev.itineraryDays.length + 1;
      const newDay: CmsTourItineraryDay = {
        id: null,
        dayNumber: nextNum,
        title: `Day ${nextNum}`,
        description: "",
        activities: [],
        translations: {},
        sortOrder: nextNum * 10,
      };
      return { ...prev, itineraryDays: [...prev.itineraryDays, newDay] };
    });
  };

  const updateItineraryDay = (
    index: number,
    updater: (day: CmsTourItineraryDay) => CmsTourItineraryDay,
  ) => {
    setTour((prev) => ({
      ...prev,
      itineraryDays: prev.itineraryDays.map((day, idx) =>
        idx === index ? updater(day) : day,
      ),
    }));
  };

  const removeItineraryDay = (index: number) => {
    setTour((prev) => ({
      ...prev,
      itineraryDays: prev.itineraryDays
        .filter((_, idx) => idx !== index)
        .map((day, idx) => ({ ...day, dayNumber: idx + 1, sortOrder: (idx + 1) * 10 })),
    }));
  };

  const moveItineraryDay = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    setTour((prev) => {
      if (target < 0 || target >= prev.itineraryDays.length) return prev;
      const next = [...prev.itineraryDays];
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      return {
        ...prev,
        itineraryDays: next.map((day, idx) => ({
          ...day,
          dayNumber: idx + 1,
          sortOrder: (idx + 1) * 10,
        })),
      };
    });
  };

  // Media gallery handlers
  const handleMediaSelect = (selection: MediaPickerSelection) => {
    const picked =
      selection.mode === "multiple"
        ? selection.media
        : selection.media
          ? [selection.media]
          : [];

    if (picked.length > 0) {
      setTour((prev) => {
        const existingIds = new Set(prev.media.map((m) => m.mediaAssetId));
        const additions: CmsTourMediaItem[] = picked
          .filter((asset) => !existingIds.has(asset.id))
          .map((asset, idx) => ({
            id: null,
            mediaAssetId: asset.id,
            isPrimary: prev.media.length === 0 && idx === 0,
            altText: asset.altText || "",
            translations: {},
            sortOrder: (prev.media.length + idx + 1) * 10,
            objectKey: asset.objectKey,
            originalFilename: asset.originalFilename,
            publicUrl: asset.publicUrl,
          }));
        return { ...prev, media: [...prev.media, ...additions] };
      });
    }
    setMediaPickerOpen(false);
  };

  const setPrimaryMedia = (assetId: string) => {
    setTour((prev) => ({
      ...prev,
      media: prev.media.map((item) => ({
        ...item,
        isPrimary: item.mediaAssetId === assetId,
      })),
    }));
  };

  const moveMedia = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    setTour((prev) => {
      if (target < 0 || target >= prev.media.length) return prev;
      const next = [...prev.media];
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      return {
        ...prev,
        media: next.map((item, idx) => ({ ...item, sortOrder: (idx + 1) * 10 })),
      };
    });
  };

  const removeMedia = (assetId: string) => {
    setTour((prev) => {
      const remaining = prev.media.filter((item) => item.mediaAssetId !== assetId);
      if (remaining.length > 0 && !remaining.some((item) => item.isPrimary)) {
        remaining[0] = { ...remaining[0], isPrimary: true };
      }
      return { ...prev, media: remaining };
    });
  };

  const updateMediaItem = (
    assetId: string,
    updater: (item: CmsTourMediaItem) => CmsTourMediaItem,
  ) => {
    setTour((prev) => ({
      ...prev,
      media: prev.media.map((item) =>
        item.mediaAssetId === assetId ? updater(item) : item,
      ),
    }));
  };

  const saveTour = (thenStatus?: TourPublicationStatus) => {
    if (thenStatus === "published") {
      const readiness = validateTourCanPublish({
        title: tour.title,
        slug: tour.slug || tour.title,
        shortDescription: tour.shortDescription,
        destinationId: tour.destinationId,
        categoryId: tour.categoryId,
        tourTypeId: tour.tourTypeId,
      });
      if (!readiness.ok) {
        setFeedback({ ok: false, message: readiness.error });
        return;
      }
    }

    startTransition(async () => {
      const saveResult = await saveCmsTourAction({
        id: tour.id,
        slug: tour.slug,
        serviceCode: tour.serviceCode,
        title: tour.title,
        destinationId: tour.destinationId,
        additionalDestinationIds: tour.additionalDestinationIds,
        categoryId: tour.categoryId,
        tourTypeId: tour.tourTypeId,
        cancellationPolicyId: tour.cancellationPolicyId,
        themeIds: tour.themeIds,
        featureIds: tour.featureIds,
        guideLanguageIds: tour.guideLanguageIds,
        pickupLocationIds: tour.pickupLocationIds,
        shortDescription: tour.shortDescription,
        fullDescription: tour.fullDescription,
        highlights: tour.highlights,
        durationValue: durationInput.trim() === "" ? null : durationInput,
        durationUnit: tour.durationUnit,
        importantInfo: tour.importantInfo,
        additionalInfo: tour.additionalInfo,
        seoTitle: tour.seoTitle,
        seoDescription: tour.seoDescription,
        showPriceBadge: tour.showPriceBadge,
        showNewBadge: tour.showNewBadge,
        priceBadgeText: tour.priceBadgeText,
        priceTooltip: tour.priceTooltip,
        translations: tour.translations,
        itineraryDays: tour.itineraryDays.map((day) => ({
          id: day.id,
          title: day.title,
          description: day.description,
          activities: day.activities,
          translations: day.translations,
        })),
        media: tour.media.map((m) => ({
          mediaAssetId: m.mediaAssetId,
          isPrimary: m.isPrimary,
          altText: m.altText,
          translations: m.translations,
        })),
        variations: tour.variations.map((v) => ({
          id: v.id,
          slug: v.slug,
          name: v.name,
          description: v.description,
          mediaAssetId: v.mediaAssetId,
          isActive: v.isActive,
          isDefault: v.isDefault,
          translations: v.translations,
        })),
      });

      if (!saveResult.ok || !saveResult.tour) {
        setFeedback({
          ok: false,
          message: saveResult.error ?? "Unable to save tour.",
        });
        return;
      }

      const savedTour = saveResult.tour;
      setTour(savedTour);
      setDurationInput(
        savedTour.durationValue != null ? String(savedTour.durationValue) : "",
      );

      if (thenStatus && savedTour.id) {
        const statusResult = await setCmsTourStatusAction({
          id: savedTour.id,
          status: thenStatus,
        });
        if (!statusResult.ok) {
          setFeedback({
            ok: false,
            message: statusResult.error ?? "Saved tour, but status change failed.",
          });
          if (!tour.id && savedTour.id) {
            router.replace(`/cmsadmin/dashboard/content/tours/${savedTour.id}`);
          }
          return;
        }
        setTour((prev) => ({
          ...prev,
          status: statusResult.status ?? thenStatus,
          publishedAt: statusResult.publishedAt ?? prev.publishedAt,
        }));
        setFeedback({
          ok: true,
          message: statusResult.message ?? "Tour saved and status updated.",
        });
      } else {
        setFeedback({
          ok: true,
          message: saveResult.message ?? "Tour saved.",
        });
      }

      if (!tour.id && savedTour.id) {
        router.replace(`/cmsadmin/dashboard/content/tours/${savedTour.id}`);
      }
    });
  };

  return (
    <div className="space-y-6">
      {/* Sticky Action Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex items-center gap-3">
          <Link
            href="/cmsadmin/dashboard/content/tours"
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <MaterialIcon name="arrow_back" className="!text-[16px]" />
            Tours
          </Link>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-lg font-semibold text-slate-900">
                {tour.id ? tour.title || "Edit Tour" : "Create Tour"}
              </h1>
              <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-semibold capitalize text-slate-700">
                {tour.status}
              </span>
            </div>
            <p className="text-xs text-slate-500">
              One tour record across all languages. English is canonical; missing Spanish
              fields automatically fall back to English.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {tour.id ? (
            <Link
              href={`/cmsadmin/dashboard/content/tours/${tour.id}/pricing-availability`}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              <MaterialIcon name="payments" className="!text-[18px]" />
              Pricing &amp; Availability
            </Link>
          ) : null}
          <button
            type="button"
            disabled={isPending || migrationPending}
            onClick={() => saveTour()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
          >
            <MaterialIcon name="save" className="!text-[18px]" />
            {tour.id ? "Save Changes" : "Save Draft"}
          </button>
          {tour.status !== "published" ? (
            <button
              type="button"
              disabled={isPending || migrationPending}
              onClick={() => saveTour("published")}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              <MaterialIcon name="publish" className="!text-[18px]" />
              Publish
            </button>
          ) : (
            <button
              type="button"
              disabled={isPending || migrationPending}
              onClick={() => saveTour("draft")}
              className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm font-medium text-amber-900 hover:bg-amber-100 disabled:opacity-50"
            >
              Move to Draft
            </button>
          )}
          {tour.id && tour.status !== "archived" ? (
            <button
              type="button"
              disabled={isPending || migrationPending}
              onClick={() => saveTour("archived")}
              className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50"
            >
              Archive
            </button>
          ) : null}
        </div>
      </div>

      {migrationPending ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Phase 3 Tour Content tables or RPCs are not applied yet. Apply{" "}
          <code>database-ngk-patch.sql</code> in the Supabase SQL Editor before saving.
        </div>
      ) : null}

      {feedback ? (
        <div
          className={`rounded-xl border px-4 py-3 text-sm ${
            feedback.ok
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : "border-rose-200 bg-rose-50 text-rose-900"
          }`}
        >
          {feedback.message}
        </div>
      ) : null}

      {/* Section A & G: Multilingual Content & SEO (English canonical + Spanish + future locales) */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Tour Content, Details &amp; SEO
          </h2>
          <p className="text-xs text-slate-500">
            Switch language tabs to edit English (canonical) or Spanish translations on the
            same tour record. Saving preserves translations for all other locales.
          </p>
        </div>

        <LanguageTabs
          languages={languages}
          registry={TOUR_CONTENT_TRANSLATION_REGISTRY}
          englishValues={englishContentValues}
          translations={tour.translations}
          disabled={isPending || migrationPending}
          onEnglishChange={handleEnglishFieldChange}
          onTranslationChange={handleTranslationChange}
          renderField={({ field, locale, value, onChange, disabled }) => {
            const isList = field.input === "string_list";
            const isTextarea = field.input === "textarea" || isList;
            const stringValue = isList
              ? arrayToLines(value)
              : typeof value === "string"
                ? value
                : "";
            return (
              <label className="block text-sm">
                <span className="mb-1 block font-medium text-slate-700">
                  {field.label} ({locale.toUpperCase()})
                  {field.requiredForCompleteness && locale === "en" ? (
                    <span className="ml-1 text-rose-600">*</span>
                  ) : null}
                </span>
                {isTextarea ? (
                  <textarea
                    rows={
                      field.key === "full_description"
                        ? 6
                        : field.key === "highlights"
                          ? 4
                          : 3
                    }
                    value={stringValue}
                    onChange={(event) =>
                      onChange(
                        isList ? linesToArray(event.target.value) : event.target.value,
                      )
                    }
                    maxLength={field.maxLength}
                    disabled={disabled}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                    placeholder={
                      locale === "en"
                        ? `Enter ${field.label.toLowerCase()}...`
                        : "Optional — falls back to English if left blank"
                    }
                  />
                ) : (
                  <input
                    value={stringValue}
                    onChange={(event) => onChange(event.target.value)}
                    maxLength={field.maxLength}
                    disabled={disabled}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                    placeholder={
                      locale === "en"
                        ? `Enter ${field.label.toLowerCase()}...`
                        : "Optional — falls back to English if left blank"
                    }
                  />
                )}
              </label>
            );
          }}
        />
      </section>

      {/* Section B: Shared Operational & Taxonomy Fields (language-independent) */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Classification, Destinations &amp; Duration
          </h2>
          <p className="text-xs text-slate-500">
            Shared structural fields apply across all languages. Primary destination is kept
            automatically consistent with additional destinations.
          </p>
        </div>

        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          <label className="block text-sm">
            <span className="mb-1 block font-medium text-slate-700">Slug</span>
            <input
              value={tour.slug}
              onChange={(event) =>
                setTour((prev) => ({ ...prev, slug: event.target.value }))
              }
              placeholder="auto-generated from English title if blank"
              disabled={isPending || migrationPending}
              className="w-full rounded-lg border border-slate-200 px-3 py-2"
            />
          </label>

          <label className="block text-sm">
            <span className="mb-1 block font-medium text-slate-700">
              Service Code / Tour Code
            </span>
            <input
              value={tour.serviceCode ?? ""}
              onChange={(event) =>
                setTour((prev) => ({
                  ...prev,
                  serviceCode: event.target.value,
                }))
              }
              maxLength={80}
              disabled={isPending || migrationPending}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm"
            />
            <span className="mt-1 block text-[11px] text-slate-500">
              Unique operator code (case-insensitive, trimmed on save). Leave blank only if unassigned.
            </span>
          </label>

          <label className="block text-sm">
            <span className="mb-1 block font-medium text-slate-700">
              Primary Destination <span className="text-rose-600">*</span>
            </span>
            <select
              value={tour.destinationId ?? ""}
              onChange={(event) => handlePrimaryDestinationChange(event.target.value)}
              disabled={isPending || migrationPending}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2"
            >
              <option value="">Select primary destination</option>
              {destinations.map((dest) => (
                <option key={dest.id} value={dest.id}>
                  {dest.name}
                </option>
              ))}
            </select>
          </label>

          <label className="block text-sm">
            <span className="mb-1 block font-medium text-slate-700">
              Category <span className="text-rose-600">*</span>
            </span>
            <select
              value={tour.categoryId ?? ""}
              onChange={(event) =>
                setTour((prev) => ({ ...prev, categoryId: event.target.value || null }))
              }
              disabled={isPending || migrationPending}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2"
            >
              <option value="">Select category</option>
              {masterData.categories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
                </option>
              ))}
            </select>
          </label>

          <label className="block text-sm">
            <span className="mb-1 block font-medium text-slate-700">
              Tour Type <span className="text-rose-600">*</span>
            </span>
            <select
              value={tour.tourTypeId ?? ""}
              onChange={(event) =>
                setTour((prev) => ({ ...prev, tourTypeId: event.target.value || null }))
              }
              disabled={isPending || migrationPending}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2"
            >
              <option value="">Select tour type</option>
              {masterData.types.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </label>

          <label className="block text-sm">
            <span className="mb-1 block font-medium text-slate-700">
              Cancellation Policy
            </span>
            <select
              value={tour.cancellationPolicyId ?? ""}
              onChange={(event) =>
                setTour((prev) => ({
                  ...prev,
                  cancellationPolicyId: event.target.value || null,
                }))
              }
              disabled={isPending || migrationPending}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2"
            >
              <option value="">None selected</option>
              {masterData.cancellationPolicies.map((pol) => (
                <option key={pol.id} value={pol.id}>
                  {pol.name}
                </option>
              ))}
            </select>
          </label>

          <div className="grid grid-cols-2 gap-2">
            <label className="block text-sm">
              <span className="mb-1 block font-medium text-slate-700">Duration</span>
              <input
                type="number"
                min={1}
                max={3650}
                value={durationInput}
                onChange={(event) => setDurationInput(event.target.value)}
                placeholder="e.g. 6"
                disabled={isPending || migrationPending}
                className="w-full rounded-lg border border-slate-200 px-3 py-2"
              />
            </label>
            <label className="block text-sm">
              <span className="mb-1 block font-medium text-slate-700">Unit</span>
              <select
                value={tour.durationUnit}
                onChange={(event) =>
                  setTour((prev) => ({
                    ...prev,
                    durationUnit: event.target.value as TourDurationUnit,
                  }))
                }
                disabled={isPending || migrationPending}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2"
              >
                {TOUR_DURATION_UNITS.map((unit) => (
                  <option key={unit} value={unit}>
                    {TOUR_DURATION_UNIT_LABELS[unit]}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>

        {/* Multi-select associations */}
        <div className="grid gap-4 pt-2 md:grid-cols-2">
          <div className="rounded-lg border border-slate-200 p-3">
            <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
              Additional Destinations
            </div>
            <div className="flex max-h-36 flex-wrap gap-2 overflow-y-auto">
              {destinations
                .filter((d) => d.id !== tour.destinationId)
                .map((dest) => {
                  const checked = tour.additionalDestinationIds.includes(dest.id);
                  return (
                    <label
                      key={dest.id}
                      className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md border px-2 py-1 text-xs ${
                        checked
                          ? "border-blue-500 bg-blue-50 text-blue-700"
                          : "border-slate-200 text-slate-700"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={isPending || migrationPending}
                        onChange={() =>
                          setTour((prev) => {
                            if (!checked && !prev.destinationId) {
                              return {
                                ...prev,
                                destinationId: dest.id,
                                additionalDestinationIds: prev.additionalDestinationIds.filter(
                                  (id) => id !== dest.id,
                                ),
                              };
                            }
                            return {
                              ...prev,
                              additionalDestinationIds: toggleOrderedId(
                                prev.additionalDestinationIds,
                                dest.id,
                              ),
                            };
                          })
                        }
                      />
                      {dest.name}
                    </label>
                  );
                })}
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 p-3">
            <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
              Themes
            </div>
            <div className="flex max-h-36 flex-wrap gap-2 overflow-y-auto">
              {masterData.themes.map((theme) => {
                const checked = tour.themeIds.includes(theme.id);
                return (
                  <label
                    key={theme.id}
                    className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md border px-2 py-1 text-xs ${
                      checked
                        ? "border-blue-500 bg-blue-50 text-blue-700"
                        : "border-slate-200 text-slate-700"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={isPending || migrationPending}
                      onChange={() =>
                        setTour((prev) => ({
                          ...prev,
                          themeIds: toggleOrderedId(prev.themeIds, theme.id),
                        }))
                      }
                    />
                    {theme.name}
                  </label>
                );
              })}
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 p-3">
            <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
              Guide Languages
            </div>
            <div className="flex max-h-36 flex-wrap gap-2 overflow-y-auto">
              {masterData.guideLanguages.map((lang) => {
                const checked = tour.guideLanguageIds.includes(lang.id);
                return (
                  <label
                    key={lang.id}
                    className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md border px-2 py-1 text-xs ${
                      checked
                        ? "border-blue-500 bg-blue-50 text-blue-700"
                        : "border-slate-200 text-slate-700"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={isPending || migrationPending}
                      onChange={() =>
                        setTour((prev) => ({
                          ...prev,
                          guideLanguageIds: toggleOrderedId(prev.guideLanguageIds, lang.id),
                        }))
                      }
                    />
                    {lang.name}
                  </label>
                );
              })}
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 p-3">
            <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
              Pickup Locations
            </div>
            <div className="flex max-h-36 flex-wrap gap-2 overflow-y-auto">
              {masterData.pickupLocations.length === 0 ? (
                <span className="text-xs text-slate-400">
                  No pickup locations defined in Tours Setting yet.
                </span>
              ) : (
                masterData.pickupLocations.map((loc) => {
                  const checked = tour.pickupLocationIds.includes(loc.id);
                  return (
                    <label
                      key={loc.id}
                      className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md border px-2 py-1 text-xs ${
                        checked
                          ? "border-blue-500 bg-blue-50 text-blue-700"
                          : "border-slate-200 text-slate-700"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={isPending || migrationPending}
                        onChange={() =>
                          setTour((prev) => ({
                            ...prev,
                            pickupLocationIds: toggleOrderedId(
                              prev.pickupLocationIds,
                              loc.id,
                            ),
                          }))
                        }
                      />
                      {loc.name}
                    </label>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Section D: Inclusions, Exclusions & Amenities */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Inclusions, Exclusions &amp; Amenities
          </h2>
          <p className="text-xs text-slate-500">
            Select from reusable Tours Setting service features while preserving
            inclusion vs exclusion distinction.
          </p>
        </div>

        <div className="grid gap-4 md:grid-cols-3">
          {SERVICE_FEATURE_KINDS.map((kind) => (
            <div key={kind} className="rounded-lg border border-slate-200 p-3 space-y-2">
              <div className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                {SERVICE_FEATURE_KIND_LABELS[kind]}s
              </div>
              <div className="space-y-1.5 max-h-56 overflow-y-auto">
                {featuresByKind[kind].map((feature) => {
                  const checked = tour.featureIds.includes(feature.id);
                  return (
                    <label
                      key={feature.id}
                      className="flex cursor-pointer items-center gap-2 text-xs text-slate-700"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={isPending || migrationPending}
                        onChange={() =>
                          setTour((prev) => ({
                            ...prev,
                            featureIds: toggleOrderedId(prev.featureIds, feature.id),
                          }))
                        }
                      />
                      <MaterialIcon
                        name={feature.icon}
                        className="!text-[15px] text-slate-500"
                      />
                      <span>{feature.name}</span>
                    </label>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Section C: Itinerary Days */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Itinerary Days</h2>
            <p className="text-xs text-slate-500">
              Each day is stored as a dedicated child record with flat per-day translations.
            </p>
          </div>
          <button
            type="button"
            disabled={isPending || migrationPending}
            onClick={addItineraryDay}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <MaterialIcon name="add" className="!text-[16px]" />
            Add Day
          </button>
        </div>

        {tour.itineraryDays.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-200 p-6 text-center text-sm text-slate-500">
            No itinerary days added yet. Click “Add Day” to build a day-by-day schedule.
          </div>
        ) : (
          <div className="space-y-4">
            {tour.itineraryDays.map((day, idx) => (
              <div
                key={day.id ?? `new-day-${idx}`}
                className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-slate-800">
                    Day {idx + 1}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={isPending || idx === 0}
                      aria-label={`Move day ${idx + 1} up`}
                      onClick={() => moveItineraryDay(idx, -1)}
                      className="rounded border border-slate-200 bg-white px-2 py-1 text-xs text-slate-600 hover:bg-slate-50 disabled:opacity-40"
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      disabled={isPending || idx === tour.itineraryDays.length - 1}
                      aria-label={`Move day ${idx + 1} down`}
                      onClick={() => moveItineraryDay(idx, 1)}
                      className="rounded border border-slate-200 bg-white px-2 py-1 text-xs text-slate-600 hover:bg-slate-50 disabled:opacity-40"
                    >
                      ↓
                    </button>
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => removeItineraryDay(idx)}
                      className="rounded border border-rose-200 bg-white px-2 py-1 text-xs font-medium text-rose-700 hover:bg-rose-50"
                    >
                      Remove
                    </button>
                  </div>
                </div>

                <LanguageTabs
                  languages={languages}
                  registry={TOUR_ITINERARY_DAY_TRANSLATION_REGISTRY}
                  englishValues={{
                    title: day.title,
                    description: day.description,
                    activities: day.activities,
                  }}
                  translations={day.translations}
                  disabled={isPending || migrationPending}
                  onEnglishChange={(field, value) =>
                    updateItineraryDay(idx, (current) => {
                      if (field === "title") return { ...current, title: String(value ?? "") };
                      if (field === "description")
                        return { ...current, description: String(value ?? "") };
                      if (field === "activities") {
                        return {
                          ...current,
                          activities: Array.isArray(value)
                            ? value.map((v) => String(v))
                            : linesToArray(String(value ?? "")),
                        };
                      }
                      return current;
                    })
                  }
                  onTranslationChange={(locale, field, value) =>
                    updateItineraryDay(idx, (current) => ({
                      ...current,
                      translations: setTranslationField(
                        current.translations,
                        locale,
                        field,
                        value,
                      ),
                    }))
                  }
                  renderField={({ field, locale, value, onChange, disabled }) => {
                    const isList = field.input === "string_list";
                    const isTextarea = field.input === "textarea" || isList;
                    const str = isList
                      ? arrayToLines(value)
                      : typeof value === "string"
                        ? value
                        : "";
                    return (
                      <label className="block text-sm">
                        <span className="mb-1 block text-xs font-medium text-slate-700">
                          {field.label} ({locale.toUpperCase()})
                        </span>
                        {isTextarea ? (
                          <textarea
                            rows={2}
                            value={str}
                            onChange={(event) =>
                              onChange(
                                isList
                                  ? linesToArray(event.target.value)
                                  : event.target.value,
                              )
                            }
                            disabled={disabled}
                            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
                          />
                        ) : (
                          <input
                            value={str}
                            onChange={(event) => onChange(event.target.value)}
                            disabled={disabled}
                            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
                          />
                        )}
                      </label>
                    );
                  }}
                />
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Section F: Images & Gallery (R2 MediaPicker) */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Images &amp; Gallery</h2>
            <p className="text-xs text-slate-500">
              Select images from Cloudflare R2. Order, primary thumbnail, and alt text
              translations are stored on this tour without mutating shared media assets.
            </p>
          </div>
          <button
            type="button"
            disabled={isPending || migrationPending}
            onClick={() => setMediaPickerOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <MaterialIcon name="add_photo_alternate" className="!text-[16px]" />
            Select from R2 Media Library
          </button>
        </div>

        {!primaryDestinationSlug ? (
          <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
            This tour has no primary destination yet. When uploading, select a destination in
            the media popup so images are stored under the correct R2 folder. Choosing an
            upload destination does not change this tour&apos;s destination assignment.
          </p>
        ) : null}

        {tour.media.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-200 p-4 text-center text-sm text-slate-500">
            No gallery images linked yet.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
            {tour.media.map((item, idx) => (
              <article
                key={item.mediaAssetId}
                className="flex min-w-0 flex-col overflow-hidden rounded-lg border border-slate-200 bg-white shadow-xs"
              >
                <div className="h-40 w-full shrink-0 overflow-hidden bg-slate-100">
                  {item.publicUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={item.publicUrl}
                      alt={item.altText || item.originalFilename}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center">
                      <MaterialIcon name="image" className="!text-[28px] text-slate-400" />
                    </div>
                  )}
                </div>

                <div className="flex min-w-0 flex-1 flex-col gap-2 p-2.5">
                  <div className="flex min-w-0 items-start justify-between gap-2">
                    <div className="min-w-0 space-y-1">
                      <p
                        className="truncate text-xs font-medium text-slate-800"
                        title={item.originalFilename || item.objectKey}
                      >
                        {item.originalFilename || item.objectKey}
                      </p>
                      {item.isPrimary ? (
                        <span className="inline-flex rounded bg-blue-600 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-white">
                          Primary
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={isPending}
                          onClick={() => setPrimaryMedia(item.mediaAssetId)}
                          className="rounded border border-slate-200 px-1.5 py-0.5 text-[11px] font-medium text-slate-600 hover:bg-slate-50"
                        >
                          Set as Primary
                        </button>
                      )}
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        disabled={isPending || idx === 0}
                        aria-label="Move image earlier"
                        onClick={() => moveMedia(idx, -1)}
                        className="rounded border border-slate-200 px-1.5 py-0.5 text-xs text-slate-600 disabled:opacity-40"
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        disabled={isPending || idx === tour.media.length - 1}
                        aria-label="Move image later"
                        onClick={() => moveMedia(idx, 1)}
                        className="rounded border border-slate-200 px-1.5 py-0.5 text-xs text-slate-600 disabled:opacity-40"
                      >
                        ↓
                      </button>
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() => removeMedia(item.mediaAssetId)}
                        className="rounded border border-rose-200 px-1.5 py-0.5 text-xs font-medium text-rose-700 hover:bg-rose-50"
                      >
                        Remove
                      </button>
                    </div>
                  </div>

                  <LanguageTabs
                    languages={languages}
                    registry={TOUR_MEDIA_TRANSLATION_REGISTRY}
                    englishValues={{ alt_text: item.altText }}
                    translations={item.translations}
                    disabled={isPending || migrationPending}
                    compact
                    fieldsClassName="space-y-1"
                    onEnglishChange={(_, value) =>
                      updateMediaItem(item.mediaAssetId, (current) => ({
                        ...current,
                        altText: String(value ?? ""),
                      }))
                    }
                    onTranslationChange={(locale, field, value) =>
                      updateMediaItem(item.mediaAssetId, (current) => ({
                        ...current,
                        translations: setTranslationField(
                          current.translations,
                          locale,
                          field,
                          String(value ?? ""),
                        ),
                      }))
                    }
                    renderField={({ field, locale, value, onChange, disabled }) => (
                      <label className="block text-xs">
                        <span className="mb-0.5 block font-medium text-slate-600">
                          {field.label} ({locale.toUpperCase()})
                        </span>
                        <input
                          value={typeof value === "string" ? value : ""}
                          onChange={(event) => onChange(event.target.value)}
                          maxLength={field.maxLength ?? 240}
                          disabled={disabled}
                          className="w-full rounded-md border border-slate-200 px-2 py-1 text-xs"
                          placeholder={
                            locale === "en"
                              ? "Describe the image for accessibility & SEO"
                              : "Optional — falls back to English"
                          }
                        />
                      </label>
                    )}
                  />
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      <TourVariantGroupSection
        currentTourId={tour.id}
        currentTourTitle={tour.title}
        currentTourSlug={tour.slug}
        currentTourStatus={tour.status}
        initialGroup={tour.variantGroup}
        availableTours={availableToursForVariants}
        languages={languages}
        disabled={isPending || migrationPending}
        migrationPending={variantGroupMigrationPending}
        onGroupChange={(nextGroup) =>
          setTour((prev) => ({ ...prev, variantGroup: nextGroup }))
        }
      />

      <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Price Card Display Controls
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Manage the tour card badge and price info tooltip for this tour
            (English canonical with Spanish &amp; Arabic translations).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-6">
          <label className="inline-flex cursor-pointer items-center gap-2.5 text-sm font-medium text-slate-700">
            <input
              type="checkbox"
              checked={tour.showPriceBadge}
              disabled={isPending || migrationPending}
              onChange={(event) =>
                setTour((prev) => ({
                  ...prev,
                  showPriceBadge: event.target.checked,
                }))
              }
            />
            <span>Enable tour card badge</span>
          </label>

          <label className="inline-flex cursor-pointer items-center gap-2.5 text-sm font-medium text-slate-700">
            <input
              type="checkbox"
              checked={tour.showNewBadge}
              disabled={isPending || migrationPending}
              onChange={(event) =>
                setTour((prev) => ({
                  ...prev,
                  showNewBadge: event.target.checked,
                }))
              }
            />
            <span>Show &ldquo;NEW&rdquo; badge</span>
          </label>
        </div>

        <LanguageTabs
          languages={languages}
          registry={TOUR_PRICE_CARD_TRANSLATION_REGISTRY}
          englishValues={{
            price_badge_text: tour.priceBadgeText,
            price_tooltip: tour.priceTooltip,
          }}
          translations={tour.translations}
          fieldsClassName="grid gap-4 sm:grid-cols-2"
          onEnglishChange={handleEnglishFieldChange}
          onTranslationChange={handleTranslationChange}
          disabled={isPending || migrationPending}
          renderField={({ field, locale, value, onChange, disabled }) => (
            <div key={`${locale}-${field.key}`}>
              <label
                htmlFor={`tour-${locale}-${field.key}`}
                className="mb-1 block text-xs font-medium text-slate-700"
              >
                {field.label}
              </label>
              <input
                id={`tour-${locale}-${field.key}`}
                type="text"
                maxLength={field.maxLength}
                value={typeof value === "string" ? value : ""}
                disabled={disabled}
                placeholder={
                  field.key === "price_badge_text"
                    ? "e.g. Best Price, Top Rated, Popular Choice"
                    : "Enter price info tooltip for this tour (optional)"
                }
                onChange={(event) => onChange(event.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none disabled:bg-slate-50"
              />
            </div>
          )}
        />
      </section>

      <MediaPicker
        open={mediaPickerOpen}
        onClose={() => setMediaPickerOpen(false)}
        onSelect={handleMediaSelect}
        mode="multiple"
        title="Select tour gallery images"
        initialCategory="tours"
        uploadCategory="tours"
        uploadDestinationSlug={primaryDestinationSlug}
        uploadContentSlug={tour.slug || null}
        uploadContentTitle={tour.title || null}
        uploadMediaRole="gallery"
        destinations={destinations}
        selectedIds={tour.media.map((m) => m.mediaAssetId)}
      />
    </div>
  );
}
