"use client";

import { useMemo, useState, useTransition } from "react";
import {
  deleteTourMasterAction,
  reorderTourMasterAction,
  saveTourCardReferencePaxTierAction,
  setTourMasterEnabledAction,
  upsertCancellationPolicyAction,
  upsertGuideLanguageAction,
  upsertPickupLocationAction,
  upsertServiceFeatureAction,
  upsertTourTaxonomyAction,
  type TourCardReferencePaxTierActionResult,
  type TourMasterActionResult,
} from "@/app/cmsadmin/dashboard/content/tours-master/actions";
import { IconPicker } from "@/components/cms/IconPicker";
import { LanguageTabs } from "@/components/cms/LanguageTabs";
import { MaterialIcon } from "@/components/ui/MaterialIcon";
import {
  CANCELLATION_POLICY_TRANSLATION_REGISTRY,
  GUIDE_LANGUAGE_TRANSLATION_REGISTRY,
  PICKUP_LOCATION_TRANSLATION_REGISTRY,
  TAXONOMY_TRANSLATION_REGISTRY,
} from "@/lib/cms/tours-master-validation";
import { DEFAULT_TOUR_CARD_REFERENCE_PAX_TIER } from "@/lib/tours/card-reference-price";
import { setTranslationField } from "@/lib/i18n/translations";
import { MAX_TOUR_PRICING_LEVELS } from "@/types/booking-engine";
import type { PublicLanguage } from "@/types/locales";
import type { CmsDestination } from "@/types/media";
import {
  SERVICE_FEATURE_KINDS,
  SERVICE_FEATURE_KIND_LABELS,
  type CmsCancellationPolicy,
  type CmsGuideLanguage,
  type CmsPickupLocation,
  type CmsTourTaxonomyItem,
  type ServiceFeatureKind,
  type TourMasterDataBundle,
  type TourMasterEntity,
  type TourTaxonomyEntity,
} from "@/types/tours-master";
import type { TranslationMap } from "@/types/translations";

type TabId =
  | "categories"
  | "types"
  | "themes"
  | "features"
  | "policies"
  | "guideLanguages"
  | "pickupLocations";

type TabDef = {
  id: TabId;
  entity: TourMasterEntity;
  label: string;
  icon: string;
  description: string;
};

const TABS: readonly TabDef[] = [
  {
    id: "categories",
    entity: "category",
    label: "Tour Categories",
    icon: "category",
    description: "Product classification for tours (e.g. Adventure, Cultural, Desert & Safari).",
  },
  {
    id: "types",
    entity: "type",
    label: "Tour Types",
    icon: "tour",
    description: "Delivery format for tours (e.g. Private, Shared, Guided, Day Trip, Multi-Day).",
  },
  {
    id: "themes",
    entity: "theme",
    label: "Tour Themes",
    icon: "auto_awesome",
    description: "Many-to-many thematic tags (e.g. Family, Luxury, Romantic, Cultural).",
  },
  {
    id: "features",
    entity: "feature",
    label: "Features",
    icon: "checklist",
    description: "Reusable inclusions, exclusions, and amenities/facilities.",
  },
  {
    id: "policies",
    entity: "cancellation_policy",
    label: "Cancellation Policies",
    icon: "policy",
    description: "Reusable cancellation terms and free-cancellation windows.",
  },
  {
    id: "guideLanguages",
    entity: "guide_language",
    label: "Guide Languages",
    icon: "translate",
    description: "Languages spoken by tour guides (independent of CMS interface languages).",
  },
  {
    id: "pickupLocations",
    entity: "pickup_location",
    label: "Pickup Locations",
    icon: "location_on",
    description: "Reusable pickup points and meeting instructions linked to destinations.",
  },
];

type Props = {
  initialData: TourMasterDataBundle;
  destinations: CmsDestination[];
  languages: PublicLanguage[];
  migrationPending: boolean;
  tourCardReferencePaxTier: number;
  tourManagerSettingsMigrationPending: boolean;
};

type TaxonomyDraft = {
  id: string | null;
  name: string;
  slug: string;
  icon: string;
  translations: TranslationMap;
  isEnabled: boolean;
  sortOrder: string;
};

type FeatureDraft = TaxonomyDraft & {
  kind: ServiceFeatureKind;
};

type PolicyDraft = {
  id: string | null;
  name: string;
  slug: string;
  isRefundable: boolean;
  freeCancelHours: string;
  summary: string;
  translations: TranslationMap;
  isEnabled: boolean;
  sortOrder: string;
};

type GuideLanguageDraft = {
  id: string | null;
  code: string;
  name: string;
  nativeName: string;
  translations: TranslationMap;
  isEnabled: boolean;
  sortOrder: string;
};

type PickupDraft = {
  id: string | null;
  name: string;
  slug: string;
  destinationId: string;
  address: string;
  instructions: string;
  translations: TranslationMap;
  isEnabled: boolean;
  sortOrder: string;
};

const emptyTaxonomyDraft = (icon: string): TaxonomyDraft => ({
  id: null,
  name: "",
  slug: "",
  icon,
  translations: {},
  isEnabled: true,
  sortOrder: "100",
});

const emptyFeatureDraft = (kind: ServiceFeatureKind = "inclusion"): FeatureDraft => ({
  id: null,
  kind,
  name: "",
  slug: "",
  icon: kind === "exclusion" ? "cancel" : kind === "amenity" ? "star" : "check_circle",
  translations: {},
  isEnabled: true,
  sortOrder: "100",
});

const emptyPolicyDraft = (): PolicyDraft => ({
  id: null,
  name: "",
  slug: "",
  isRefundable: true,
  freeCancelHours: "24",
  summary: "",
  translations: {},
  isEnabled: true,
  sortOrder: "100",
});

const emptyGuideLanguageDraft = (): GuideLanguageDraft => ({
  id: null,
  code: "",
  name: "",
  nativeName: "",
  translations: {},
  isEnabled: true,
  sortOrder: "100",
});

const emptyPickupDraft = (): PickupDraft => ({
  id: null,
  name: "",
  slug: "",
  destinationId: "",
  address: "",
  instructions: "",
  translations: {},
  isEnabled: true,
  sortOrder: "100",
});

export function ToursMasterDataClient({
  initialData,
  destinations,
  languages,
  migrationPending,
  tourCardReferencePaxTier: initialTourCardReferencePaxTier,
  tourManagerSettingsMigrationPending: initialTourManagerSettingsMigrationPending,
}: Props) {
  const [bundle, setBundle] = useState<TourMasterDataBundle>(initialData);
  const [activeTab, setActiveTab] = useState<TabId>("categories");
  const [search, setSearch] = useState("");
  const [featureKindFilter, setFeatureKindFilter] = useState<ServiceFeatureKind | "all">(
    "all",
  );
  const [feedback, setFeedback] = useState<TourMasterActionResult | null>(null);
  const [settingsFeedback, setSettingsFeedback] =
    useState<TourCardReferencePaxTierActionResult | null>(null);
  const [referencePaxTierInput, setReferencePaxTierInput] = useState(() =>
    String(initialTourCardReferencePaxTier),
  );
  const [savedReferencePaxTier, setSavedReferencePaxTier] = useState(
    initialTourCardReferencePaxTier,
  );
  const [tourManagerSettingsMigrationPending, setTourManagerSettingsMigrationPending] =
    useState(initialTourManagerSettingsMigrationPending);
  const [isPending, startTransition] = useTransition();

  const [taxonomyDraft, setTaxonomyDraft] = useState<TaxonomyDraft>(() =>
    emptyTaxonomyDraft("category"),
  );
  const [featureDraft, setFeatureDraft] = useState<FeatureDraft>(() =>
    emptyFeatureDraft("inclusion"),
  );
  const [policyDraft, setPolicyDraft] = useState<PolicyDraft>(emptyPolicyDraft);
  const [guideLangDraft, setGuideLangDraft] = useState<GuideLanguageDraft>(
    emptyGuideLanguageDraft,
  );
  const [pickupDraft, setPickupDraft] = useState<PickupDraft>(emptyPickupDraft);

  const destinationById = useMemo(() => {
    const map = new Map<string, CmsDestination>();
    for (const dest of destinations) {
      map.set(dest.id, dest);
    }
    return map;
  }, [destinations]);

  const currentTab = TABS.find((t) => t.id === activeTab) ?? TABS[0];

  const defaultIconForTab = (tab: TabId): string => {
    if (tab === "types") return "tour";
    if (tab === "themes") return "auto_awesome";
    return "category";
  };

  const resetAllDrafts = (nextTab: TabId) => {
    setTaxonomyDraft(emptyTaxonomyDraft(defaultIconForTab(nextTab)));
    setFeatureDraft(emptyFeatureDraft("inclusion"));
    setPolicyDraft(emptyPolicyDraft());
    setGuideLangDraft(emptyGuideLanguageDraft());
    setPickupDraft(emptyPickupDraft());
  };

  const switchTab = (tab: TabId) => {
    setActiveTab(tab);
    setSearch("");
    setFeedback(null);
    resetAllDrafts(tab);
  };

  const handleActionResult = (result: TourMasterActionResult, onSuccess?: () => void) => {
    setFeedback(result);
    if (result.ok && result.bundle) {
      setBundle(result.bundle);
      onSuccess?.();
    }
  };

  const submitReferencePaxTier = () => {
    startTransition(async () => {
      const result = await saveTourCardReferencePaxTierAction({
        tourCardReferencePaxTier: referencePaxTierInput,
      });
      setSettingsFeedback(result);
      if (typeof result.migrationPending === "boolean") {
        setTourManagerSettingsMigrationPending(result.migrationPending);
      }
      if (result.ok && result.tourCardReferencePaxTier != null) {
        setSavedReferencePaxTier(result.tourCardReferencePaxTier);
        setReferencePaxTierInput(String(result.tourCardReferencePaxTier));
      }
    });
  };

  const toggleEnabled = (entity: TourMasterEntity, id: string, nextEnabled: boolean) => {
    startTransition(async () => {
      const result = await setTourMasterEnabledAction({
        entity,
        id,
        isEnabled: nextEnabled,
      });
      handleActionResult(result);
    });
  };

  const deleteRecord = (entity: TourMasterEntity, id: string, label: string) => {
    const confirmed = window.confirm(
      `Delete “${label}”? This action cannot be undone and will fail if referenced by tours.`,
    );
    if (!confirmed) return;

    startTransition(async () => {
      const result = await deleteTourMasterAction({ entity, id });
      handleActionResult(result, () => resetAllDrafts(activeTab));
    });
  };

  const moveOrder = (
    entity: TourMasterEntity,
    orderedIds: string[],
    index: number,
    direction: -1 | 1,
  ) => {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= orderedIds.length) return;
    const next = [...orderedIds];
    const [moved] = next.splice(index, 1);
    next.splice(targetIndex, 0, moved);

    startTransition(async () => {
      const result = await reorderTourMasterAction({ entity, orderedIds: next });
      handleActionResult(result);
    });
  };

  const submitTaxonomy = (entity: TourTaxonomyEntity) => {
    startTransition(async () => {
      const result = await upsertTourTaxonomyAction({
        entity,
        id: taxonomyDraft.id,
        name: taxonomyDraft.name,
        slug: taxonomyDraft.slug,
        icon: taxonomyDraft.icon,
        translations: taxonomyDraft.translations,
        isEnabled: taxonomyDraft.isEnabled,
        sortOrder: taxonomyDraft.sortOrder,
      });
      handleActionResult(result, () =>
        setTaxonomyDraft(emptyTaxonomyDraft(defaultIconForTab(activeTab))),
      );
    });
  };

  const submitFeature = () => {
    startTransition(async () => {
      const result = await upsertServiceFeatureAction({
        id: featureDraft.id,
        kind: featureDraft.kind,
        name: featureDraft.name,
        slug: featureDraft.slug,
        icon: featureDraft.icon,
        translations: featureDraft.translations,
        isEnabled: featureDraft.isEnabled,
        sortOrder: featureDraft.sortOrder,
      });
      handleActionResult(result, () =>
        setFeatureDraft(emptyFeatureDraft(featureDraft.kind)),
      );
    });
  };

  const submitPolicy = () => {
    startTransition(async () => {
      const result = await upsertCancellationPolicyAction({
        id: policyDraft.id,
        name: policyDraft.name,
        slug: policyDraft.slug,
        isRefundable: policyDraft.isRefundable,
        freeCancelHours: policyDraft.isRefundable ? policyDraft.freeCancelHours : null,
        summary: policyDraft.summary,
        translations: policyDraft.translations,
        isEnabled: policyDraft.isEnabled,
        sortOrder: policyDraft.sortOrder,
      });
      handleActionResult(result, () => setPolicyDraft(emptyPolicyDraft()));
    });
  };

  const submitGuideLanguage = () => {
    startTransition(async () => {
      const result = await upsertGuideLanguageAction({
        id: guideLangDraft.id,
        code: guideLangDraft.code,
        name: guideLangDraft.name,
        nativeName: guideLangDraft.nativeName,
        translations: guideLangDraft.translations,
        isEnabled: guideLangDraft.isEnabled,
        sortOrder: guideLangDraft.sortOrder,
      });
      handleActionResult(result, () => setGuideLangDraft(emptyGuideLanguageDraft()));
    });
  };

  const submitPickup = () => {
    startTransition(async () => {
      const result = await upsertPickupLocationAction({
        id: pickupDraft.id,
        name: pickupDraft.name,
        slug: pickupDraft.slug,
        destinationId: pickupDraft.destinationId || null,
        address: pickupDraft.address,
        instructions: pickupDraft.instructions,
        translations: pickupDraft.translations,
        isEnabled: pickupDraft.isEnabled,
        sortOrder: pickupDraft.sortOrder,
      });
      handleActionResult(result, () => setPickupDraft(emptyPickupDraft()));
    });
  };

  const term = search.trim().toLowerCase();

  const taxonomyItems: CmsTourTaxonomyItem[] = useMemo(() => {
    const source =
      activeTab === "categories"
        ? bundle.categories
        : activeTab === "types"
          ? bundle.types
          : bundle.themes;
    return source.filter((item) =>
      term
        ? item.name.toLowerCase().includes(term) || item.slug.toLowerCase().includes(term)
        : true,
    );
  }, [activeTab, bundle.categories, bundle.types, bundle.themes, term]);

  const filteredFeatures = useMemo(
    () =>
      bundle.features.filter((item) => {
        if (featureKindFilter !== "all" && item.kind !== featureKindFilter) return false;
        if (!term) return true;
        return (
          item.name.toLowerCase().includes(term) ||
          item.slug.toLowerCase().includes(term) ||
          item.kind.toLowerCase().includes(term)
        );
      }),
    [bundle.features, featureKindFilter, term],
  );

  const filteredPolicies = useMemo(
    () =>
      bundle.cancellationPolicies.filter((item) =>
        term
          ? item.name.toLowerCase().includes(term) ||
            item.slug.toLowerCase().includes(term) ||
            item.summary.toLowerCase().includes(term)
          : true,
      ),
    [bundle.cancellationPolicies, term],
  );

  const filteredGuideLanguages = useMemo(
    () =>
      bundle.guideLanguages.filter((item) =>
        term
          ? item.name.toLowerCase().includes(term) ||
            item.code.toLowerCase().includes(term) ||
            item.nativeName.toLowerCase().includes(term)
          : true,
      ),
    [bundle.guideLanguages, term],
  );

  const filteredPickups = useMemo(
    () =>
      bundle.pickupLocations.filter((item) => {
        if (!term) return true;
        const destName = item.destinationId
          ? destinationById.get(item.destinationId)?.name ?? ""
          : "";
        return (
          item.name.toLowerCase().includes(term) ||
          item.slug.toLowerCase().includes(term) ||
          item.address.toLowerCase().includes(term) ||
          destName.toLowerCase().includes(term)
        );
      }),
    [bundle.pickupLocations, destinationById, term],
  );

  const countForTab = (tabId: TabId): number => {
    switch (tabId) {
      case "categories":
        return bundle.categories.length;
      case "types":
        return bundle.types.length;
      case "themes":
        return bundle.themes.length;
      case "features":
        return bundle.features.length;
      case "policies":
        return bundle.cancellationPolicies.length;
      case "guideLanguages":
        return bundle.guideLanguages.length;
      case "pickupLocations":
        return bundle.pickupLocations.length;
    }
  };

  const isTaxonomyTab =
    activeTab === "categories" || activeTab === "types" || activeTab === "themes";
  const taxonomyEntity: TourTaxonomyEntity =
    activeTab === "types" ? "type" : activeTab === "themes" ? "theme" : "category";

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-slate-900">Tours Setting</h1>
        <p className="mt-1 max-w-3xl text-sm text-slate-500">
          Manage reusable taxonomies, features, cancellation policies, guide languages, and
          pickup locations for the Tours content model. English is canonical; translations
          preserve untouched locales automatically.
        </p>
      </div>

      {migrationPending ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Tours master-data tables or RPCs are not applied yet. Run the latest{" "}
          <code>database-ngk-patch.sql</code> in the Supabase SQL Editor to enable full
          management.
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

      <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm space-y-4">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">
            Tour Card Reference Pax Tier
          </h2>
          <p className="mt-1 max-w-3xl text-sm text-slate-500">
            Controls the passenger tier used to derive the storefront tour card reference
            unit price (default {DEFAULT_TOUR_CARD_REFERENCE_PAX_TIER}). This is pricing
            display configuration only—not part of tour taxonomy, categories, or types.
            Individual tours may still override this when enabled in tour pricing settings.
          </p>
        </div>

        {tourManagerSettingsMigrationPending ? (
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            Tour Manager settings table or RPCs are not applied yet. Run the latest{" "}
            <code>database-ngk-patch.sql</code> in the Supabase SQL Editor to save this
            value. Until then, storefront cards use the default tier (
            {DEFAULT_TOUR_CARD_REFERENCE_PAX_TIER}).
          </div>
        ) : null}

        {settingsFeedback?.message || settingsFeedback?.error ? (
          <div
            className={`rounded-xl border px-4 py-3 text-sm ${
              settingsFeedback.ok
                ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                : "border-rose-200 bg-rose-50 text-rose-900"
            }`}
          >
            {settingsFeedback.message || settingsFeedback.error}
          </div>
        ) : null}

        <div className="flex flex-wrap items-end gap-3">
          <label className="block text-sm">
            <span className="mb-1 block font-medium text-slate-700">
              Reference pax tier
            </span>
            <input
              type="number"
              min={1}
              max={MAX_TOUR_PRICING_LEVELS}
              step={1}
              value={referencePaxTierInput}
              onChange={(event) => setReferencePaxTierInput(event.target.value)}
              className="w-full max-w-[12rem] rounded-lg border border-slate-200 px-3 py-2"
              disabled={isPending || tourManagerSettingsMigrationPending}
              aria-describedby="tour-card-reference-pax-tier-help"
            />
            <span
              id="tour-card-reference-pax-tier-help"
              className="mt-1 block text-xs text-slate-500"
            >
              Whole number from 1 to {MAX_TOUR_PRICING_LEVELS}. Saved value:{" "}
              {savedReferencePaxTier}.
            </span>
          </label>
          <button
            type="button"
            onClick={submitReferencePaxTier}
            disabled={
              isPending ||
              tourManagerSettingsMigrationPending ||
              referencePaxTierInput.trim() === ""
            }
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-3 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-60"
          >
            <MaterialIcon name="save" className="!text-[18px]" />
            Save reference tier
          </button>
        </div>
      </section>

      {/* Tabs */}
      <div
        className="flex flex-wrap gap-2 border-b border-slate-200 pb-2"
        role="tablist"
        aria-label="Tours setting sections"
      >
        {TABS.map((tab) => {
          const selected = tab.id === activeTab;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => switchTab(tab.id)}
              className={`inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition ${
                selected
                  ? "bg-slate-900 text-white"
                  : "bg-white text-slate-600 hover:bg-slate-100 hover:text-slate-900"
              }`}
            >
              <MaterialIcon name={tab.icon} className="!text-[17px]" />
              <span>{tab.label}</span>
              <span
                className={`rounded-full px-1.5 py-0.5 text-[11px] font-semibold ${
                  selected ? "bg-white/20 text-white" : "bg-slate-100 text-slate-500"
                }`}
              >
                {countForTab(tab.id)}
              </span>
            </button>
          );
        })}
      </div>

      <p className="text-sm text-slate-600">{currentTab.description}</p>

      {/* Create / Edit Form */}
      <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm space-y-4">
        {isTaxonomyTab ? (
          <>
            <h2 className="text-sm font-semibold text-slate-900">
              {taxonomyDraft.id ? `Edit ${currentTab.label.slice(0, -1)}` : `Add ${currentTab.label}`}
            </h2>
            <LanguageTabs
              languages={languages}
              registry={TAXONOMY_TRANSLATION_REGISTRY}
              englishValues={{ name: taxonomyDraft.name }}
              translations={taxonomyDraft.translations}
              disabled={isPending || migrationPending}
              onEnglishChange={(_, value) =>
                setTaxonomyDraft((prev) => ({ ...prev, name: String(value ?? "") }))
              }
              onTranslationChange={(locale, field, value) =>
                setTaxonomyDraft((prev) => ({
                  ...prev,
                  translations: setTranslationField(
                    prev.translations,
                    locale,
                    field,
                    String(value ?? ""),
                  ),
                }))
              }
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
                        ? "English canonical name"
                        : `Fallback: ${taxonomyDraft.name || "English name"}`
                    }
                  />
                </label>
              )}
            />
            <div className="grid gap-3 md:grid-cols-3">
              <label className="block text-sm">
                <span className="mb-1 block font-medium text-slate-700">Slug</span>
                <input
                  value={taxonomyDraft.slug}
                  onChange={(event) =>
                    setTaxonomyDraft((prev) => ({ ...prev, slug: event.target.value }))
                  }
                  placeholder="auto from name if empty"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2"
                  disabled={isPending || migrationPending}
                />
              </label>
              <IconPicker
                value={taxonomyDraft.icon}
                onChange={(icon) => setTaxonomyDraft((prev) => ({ ...prev, icon }))}
                disabled={isPending || migrationPending}
              />
              <label className="block text-sm">
                <span className="mb-1 block font-medium text-slate-700">Sort order</span>
                <input
                  type="number"
                  value={taxonomyDraft.sortOrder}
                  onChange={(event) =>
                    setTaxonomyDraft((prev) => ({ ...prev, sortOrder: event.target.value }))
                  }
                  className="w-full rounded-lg border border-slate-200 px-3 py-2"
                  disabled={isPending || migrationPending}
                />
              </label>
            </div>
            <label className="inline-flex items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={taxonomyDraft.isEnabled}
                onChange={(event) =>
                  setTaxonomyDraft((prev) => ({ ...prev, isEnabled: event.target.checked }))
                }
                disabled={isPending || migrationPending}
              />
              Enabled (available for tours and storefront)
            </label>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => submitTaxonomy(taxonomyEntity)}
                disabled={isPending || migrationPending}
                className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-3 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-60"
              >
                <MaterialIcon name={taxonomyDraft.id ? "save" : "add"} className="!text-[18px]" />
                {taxonomyDraft.id ? "Save changes" : "Create"}
              </button>
              {taxonomyDraft.id ? (
                <button
                  type="button"
                  onClick={() =>
                    setTaxonomyDraft(emptyTaxonomyDraft(defaultIconForTab(activeTab)))
                  }
                  disabled={isPending}
                  className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
              ) : null}
            </div>
          </>
        ) : null}

        {activeTab === "features" ? (
          <>
            <h2 className="text-sm font-semibold text-slate-900">
              {featureDraft.id ? "Edit service feature" : "Add service feature"}
            </h2>
            <LanguageTabs
              languages={languages}
              registry={TAXONOMY_TRANSLATION_REGISTRY}
              englishValues={{ name: featureDraft.name }}
              translations={featureDraft.translations}
              disabled={isPending || migrationPending}
              onEnglishChange={(_, value) =>
                setFeatureDraft((prev) => ({ ...prev, name: String(value ?? "") }))
              }
              onTranslationChange={(locale, field, value) =>
                setFeatureDraft((prev) => ({
                  ...prev,
                  translations: setTranslationField(
                    prev.translations,
                    locale,
                    field,
                    String(value ?? ""),
                  ),
                }))
              }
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
                  />
                </label>
              )}
            />
            <div className="grid gap-3 md:grid-cols-4">
              <label className="block text-sm">
                <span className="mb-1 block font-medium text-slate-700">Feature Kind</span>
                <select
                  value={featureDraft.kind}
                  onChange={(event) =>
                    setFeatureDraft((prev) => ({
                      ...prev,
                      kind: event.target.value as ServiceFeatureKind,
                    }))
                  }
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2"
                  disabled={isPending || migrationPending}
                >
                  {SERVICE_FEATURE_KINDS.map((kind) => (
                    <option key={kind} value={kind}>
                      {SERVICE_FEATURE_KIND_LABELS[kind]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block text-sm">
                <span className="mb-1 block font-medium text-slate-700">Slug</span>
                <input
                  value={featureDraft.slug}
                  onChange={(event) =>
                    setFeatureDraft((prev) => ({ ...prev, slug: event.target.value }))
                  }
                  placeholder="auto from name"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2"
                  disabled={isPending || migrationPending}
                />
              </label>
              <IconPicker
                value={featureDraft.icon}
                onChange={(icon) => setFeatureDraft((prev) => ({ ...prev, icon }))}
                disabled={isPending || migrationPending}
              />
              <label className="block text-sm">
                <span className="mb-1 block font-medium text-slate-700">Sort order</span>
                <input
                  type="number"
                  value={featureDraft.sortOrder}
                  onChange={(event) =>
                    setFeatureDraft((prev) => ({ ...prev, sortOrder: event.target.value }))
                  }
                  className="w-full rounded-lg border border-slate-200 px-3 py-2"
                  disabled={isPending || migrationPending}
                />
              </label>
            </div>
            <label className="inline-flex items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={featureDraft.isEnabled}
                onChange={(event) =>
                  setFeatureDraft((prev) => ({ ...prev, isEnabled: event.target.checked }))
                }
                disabled={isPending || migrationPending}
              />
              Enabled
            </label>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={submitFeature}
                disabled={isPending || migrationPending}
                className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-3 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-60"
              >
                <MaterialIcon name={featureDraft.id ? "save" : "add"} className="!text-[18px]" />
                {featureDraft.id ? "Save feature" : "Create feature"}
              </button>
              {featureDraft.id ? (
                <button
                  type="button"
                  onClick={() => setFeatureDraft(emptyFeatureDraft("inclusion"))}
                  className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
              ) : null}
            </div>
          </>
        ) : null}

        {activeTab === "policies" ? (
          <>
            <h2 className="text-sm font-semibold text-slate-900">
              {policyDraft.id ? "Edit cancellation policy" : "Add cancellation policy"}
            </h2>
            <LanguageTabs
              languages={languages}
              registry={CANCELLATION_POLICY_TRANSLATION_REGISTRY}
              englishValues={{ name: policyDraft.name, summary: policyDraft.summary }}
              translations={policyDraft.translations}
              disabled={isPending || migrationPending}
              onEnglishChange={(field, value) =>
                setPolicyDraft((prev) => ({ ...prev, [field]: String(value ?? "") }))
              }
              onTranslationChange={(locale, field, value) =>
                setPolicyDraft((prev) => ({
                  ...prev,
                  translations: setTranslationField(
                    prev.translations,
                    locale,
                    field,
                    String(value ?? ""),
                  ),
                }))
              }
              renderField={({ field, locale, value, onChange, disabled }) => (
                <label className="block text-sm">
                  <span className="mb-1 block font-medium text-slate-700">
                    {field.label} ({locale.toUpperCase()})
                  </span>
                  {field.key === "summary" ? (
                    <textarea
                      rows={2}
                      value={typeof value === "string" ? value : ""}
                      onChange={(event) => onChange(event.target.value)}
                      className="w-full rounded-lg border border-slate-200 px-3 py-2"
                      maxLength={field.maxLength ?? 600}
                      disabled={disabled}
                    />
                  ) : (
                    <input
                      value={typeof value === "string" ? value : ""}
                      onChange={(event) => onChange(event.target.value)}
                      className="w-full rounded-lg border border-slate-200 px-3 py-2"
                      maxLength={field.maxLength ?? 140}
                      disabled={disabled}
                    />
                  )}
                </label>
              )}
            />
            <div className="grid gap-3 md:grid-cols-3">
              <label className="block text-sm">
                <span className="mb-1 block font-medium text-slate-700">Slug</span>
                <input
                  value={policyDraft.slug}
                  onChange={(event) =>
                    setPolicyDraft((prev) => ({ ...prev, slug: event.target.value }))
                  }
                  placeholder="auto from name"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2"
                  disabled={isPending || migrationPending}
                />
              </label>
              <label className="block text-sm">
                <span className="mb-1 block font-medium text-slate-700">
                  Free cancellation window (hours)
                </span>
                <input
                  type="number"
                  min={0}
                  max={8760}
                  value={policyDraft.isRefundable ? policyDraft.freeCancelHours : ""}
                  onChange={(event) =>
                    setPolicyDraft((prev) => ({ ...prev, freeCancelHours: event.target.value }))
                  }
                  placeholder={policyDraft.isRefundable ? "e.g. 24" : "Non-refundable"}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2"
                  disabled={isPending || migrationPending || !policyDraft.isRefundable}
                />
              </label>
              <label className="block text-sm">
                <span className="mb-1 block font-medium text-slate-700">Sort order</span>
                <input
                  type="number"
                  value={policyDraft.sortOrder}
                  onChange={(event) =>
                    setPolicyDraft((prev) => ({ ...prev, sortOrder: event.target.value }))
                  }
                  className="w-full rounded-lg border border-slate-200 px-3 py-2"
                  disabled={isPending || migrationPending}
                />
              </label>
            </div>
            <div className="flex flex-wrap gap-6 text-sm text-slate-700">
              <label className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={policyDraft.isRefundable}
                  onChange={(event) =>
                    setPolicyDraft((prev) => ({ ...prev, isRefundable: event.target.checked }))
                  }
                  disabled={isPending || migrationPending}
                />
                Refundable
              </label>
              <label className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={policyDraft.isEnabled}
                  onChange={(event) =>
                    setPolicyDraft((prev) => ({ ...prev, isEnabled: event.target.checked }))
                  }
                  disabled={isPending || migrationPending}
                />
                Enabled
              </label>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={submitPolicy}
                disabled={isPending || migrationPending}
                className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-3 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-60"
              >
                <MaterialIcon name={policyDraft.id ? "save" : "add"} className="!text-[18px]" />
                {policyDraft.id ? "Save policy" : "Create policy"}
              </button>
              {policyDraft.id ? (
                <button
                  type="button"
                  onClick={() => setPolicyDraft(emptyPolicyDraft())}
                  className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
              ) : null}
            </div>
          </>
        ) : null}

        {activeTab === "guideLanguages" ? (
          <>
            <h2 className="text-sm font-semibold text-slate-900">
              {guideLangDraft.id ? "Edit guide language" : "Add guide language"}
            </h2>
            <LanguageTabs
              languages={languages}
              registry={GUIDE_LANGUAGE_TRANSLATION_REGISTRY}
              englishValues={{ name: guideLangDraft.name }}
              translations={guideLangDraft.translations}
              disabled={isPending || migrationPending}
              onEnglishChange={(_, value) =>
                setGuideLangDraft((prev) => ({ ...prev, name: String(value ?? "") }))
              }
              onTranslationChange={(locale, field, value) =>
                setGuideLangDraft((prev) => ({
                  ...prev,
                  translations: setTranslationField(
                    prev.translations,
                    locale,
                    field,
                    String(value ?? ""),
                  ),
                }))
              }
              renderField={({ field, locale, value, onChange, disabled }) => (
                <label className="block text-sm">
                  <span className="mb-1 block font-medium text-slate-700">
                    {field.label} ({locale.toUpperCase()})
                  </span>
                  <input
                    value={typeof value === "string" ? value : ""}
                    onChange={(event) => onChange(event.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2"
                    maxLength={field.maxLength ?? 100}
                    disabled={disabled}
                  />
                </label>
              )}
            />
            <div className="grid gap-3 md:grid-cols-3">
              <label className="block text-sm">
                <span className="mb-1 block font-medium text-slate-700">ISO Code</span>
                <input
                  value={guideLangDraft.code}
                  onChange={(event) =>
                    setGuideLangDraft((prev) => ({ ...prev, code: event.target.value }))
                  }
                  placeholder="e.g. en, ar, fr, zh"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2"
                  disabled={isPending || migrationPending}
                />
              </label>
              <label className="block text-sm">
                <span className="mb-1 block font-medium text-slate-700">Native Name</span>
                <input
                  value={guideLangDraft.nativeName}
                  onChange={(event) =>
                    setGuideLangDraft((prev) => ({ ...prev, nativeName: event.target.value }))
                  }
                  placeholder="e.g. العربية"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2"
                  disabled={isPending || migrationPending}
                />
              </label>
              <label className="block text-sm">
                <span className="mb-1 block font-medium text-slate-700">Sort order</span>
                <input
                  type="number"
                  value={guideLangDraft.sortOrder}
                  onChange={(event) =>
                    setGuideLangDraft((prev) => ({ ...prev, sortOrder: event.target.value }))
                  }
                  className="w-full rounded-lg border border-slate-200 px-3 py-2"
                  disabled={isPending || migrationPending}
                />
              </label>
            </div>
            <label className="inline-flex items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={guideLangDraft.isEnabled}
                onChange={(event) =>
                  setGuideLangDraft((prev) => ({ ...prev, isEnabled: event.target.checked }))
                }
                disabled={isPending || migrationPending}
              />
              Enabled
            </label>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={submitGuideLanguage}
                disabled={isPending || migrationPending}
                className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-3 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-60"
              >
                <MaterialIcon name={guideLangDraft.id ? "save" : "add"} className="!text-[18px]" />
                {guideLangDraft.id ? "Save language" : "Create language"}
              </button>
              {guideLangDraft.id ? (
                <button
                  type="button"
                  onClick={() => setGuideLangDraft(emptyGuideLanguageDraft())}
                  className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
              ) : null}
            </div>
          </>
        ) : null}

        {activeTab === "pickupLocations" ? (
          <>
            <h2 className="text-sm font-semibold text-slate-900">
              {pickupDraft.id ? "Edit pickup location" : "Add pickup location"}
            </h2>
            <LanguageTabs
              languages={languages}
              registry={PICKUP_LOCATION_TRANSLATION_REGISTRY}
              englishValues={{
                name: pickupDraft.name,
                address: pickupDraft.address,
                instructions: pickupDraft.instructions,
              }}
              translations={pickupDraft.translations}
              disabled={isPending || migrationPending}
              onEnglishChange={(field, value) =>
                setPickupDraft((prev) => ({ ...prev, [field]: String(value ?? "") }))
              }
              onTranslationChange={(locale, field, value) =>
                setPickupDraft((prev) => ({
                  ...prev,
                  translations: setTranslationField(
                    prev.translations,
                    locale,
                    field,
                    String(value ?? ""),
                  ),
                }))
              }
              renderField={({ field, locale, value, onChange, disabled }) => (
                <label className="block text-sm">
                  <span className="mb-1 block font-medium text-slate-700">
                    {field.label} ({locale.toUpperCase()})
                  </span>
                  {field.key === "instructions" ? (
                    <textarea
                      rows={2}
                      value={typeof value === "string" ? value : ""}
                      onChange={(event) => onChange(event.target.value)}
                      className="w-full rounded-lg border border-slate-200 px-3 py-2"
                      maxLength={field.maxLength ?? 600}
                      disabled={disabled}
                    />
                  ) : (
                    <input
                      value={typeof value === "string" ? value : ""}
                      onChange={(event) => onChange(event.target.value)}
                      className="w-full rounded-lg border border-slate-200 px-3 py-2"
                      maxLength={field.maxLength ?? 300}
                      disabled={disabled}
                    />
                  )}
                </label>
              )}
            />
            <div className="grid gap-3 md:grid-cols-3">
              <label className="block text-sm">
                <span className="mb-1 block font-medium text-slate-700">Slug</span>
                <input
                  value={pickupDraft.slug}
                  onChange={(event) =>
                    setPickupDraft((prev) => ({ ...prev, slug: event.target.value }))
                  }
                  placeholder="auto from name"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2"
                  disabled={isPending || migrationPending}
                />
              </label>
              <label className="block text-sm">
                <span className="mb-1 block font-medium text-slate-700">Destination</span>
                <select
                  value={pickupDraft.destinationId}
                  onChange={(event) =>
                    setPickupDraft((prev) => ({ ...prev, destinationId: event.target.value }))
                  }
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2"
                  disabled={isPending || migrationPending}
                >
                  <option value="">All / Unassigned</option>
                  {destinations.map((dest) => (
                    <option key={dest.id} value={dest.id}>
                      {dest.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block text-sm">
                <span className="mb-1 block font-medium text-slate-700">Sort order</span>
                <input
                  type="number"
                  value={pickupDraft.sortOrder}
                  onChange={(event) =>
                    setPickupDraft((prev) => ({ ...prev, sortOrder: event.target.value }))
                  }
                  className="w-full rounded-lg border border-slate-200 px-3 py-2"
                  disabled={isPending || migrationPending}
                />
              </label>
            </div>
            <label className="inline-flex items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={pickupDraft.isEnabled}
                onChange={(event) =>
                  setPickupDraft((prev) => ({ ...prev, isEnabled: event.target.checked }))
                }
                disabled={isPending || migrationPending}
              />
              Enabled
            </label>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={submitPickup}
                disabled={isPending || migrationPending}
                className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-3 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-60"
              >
                <MaterialIcon name={pickupDraft.id ? "save" : "add"} className="!text-[18px]" />
                {pickupDraft.id ? "Save pickup location" : "Create pickup location"}
              </button>
              {pickupDraft.id ? (
                <button
                  type="button"
                  onClick={() => setPickupDraft(emptyPickupDraft())}
                  className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
              ) : null}
            </div>
          </>
        ) : null}
      </section>

      {/* Search & Filter Toolbar + Data Table */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-4 py-3">
          <div className="flex flex-wrap items-center gap-2">
            {activeTab === "features" ? (
              <select
                value={featureKindFilter}
                onChange={(event) =>
                  setFeatureKindFilter(event.target.value as ServiceFeatureKind | "all")
                }
                aria-label="Filter features by kind"
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm"
              >
                <option value="all">All kinds</option>
                {SERVICE_FEATURE_KINDS.map((kind) => (
                  <option key={kind} value={kind}>
                    {SERVICE_FEATURE_KIND_LABELS[kind]}
                  </option>
                ))}
              </select>
            ) : null}
          </div>
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={`Search ${currentTab.label.toLowerCase()}...`}
            aria-label={`Search ${currentTab.label}`}
            className="w-full max-w-xs rounded-lg border border-slate-200 px-3 py-1.5 text-sm"
          />
        </div>

        <div className="overflow-x-auto">
          {isTaxonomyTab ? (
            <table className="min-w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-semibold">Item</th>
                  <th className="px-4 py-3 font-semibold">Slug</th>
                  <th className="px-4 py-3 font-semibold">Order</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody>
                {taxonomyItems.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                      No records found.
                    </td>
                  </tr>
                ) : (
                  taxonomyItems.map((item, idx) => (
                    <tr key={item.id} className="border-t border-slate-100">
                      <td className="px-4 py-3">
                        <span className="inline-flex items-center gap-2 font-medium text-slate-900">
                          <MaterialIcon name={item.icon} className="!text-[18px] text-slate-600" />
                          {item.name}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-500">{item.slug}</td>
                      <td className="px-4 py-3 text-slate-600">{item.sortOrder}</td>
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          disabled={isPending}
                          onClick={() => toggleEnabled(taxonomyEntity, item.id, !item.isEnabled)}
                          className={`inline-flex rounded-md px-2 py-0.5 text-xs font-semibold ${
                            item.isEnabled
                              ? "bg-emerald-50 text-emerald-700"
                              : "bg-slate-100 text-slate-600"
                          }`}
                        >
                          {item.isEnabled ? "Enabled" : "Disabled"}
                        </button>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            disabled={isPending || idx === 0}
                            aria-label="Move up"
                            onClick={() =>
                              moveOrder(
                                taxonomyEntity,
                                taxonomyItems.map((x) => x.id),
                                idx,
                                -1,
                              )
                            }
                            className="rounded border border-slate-200 px-1.5 py-1 text-xs text-slate-600 hover:bg-slate-50 disabled:opacity-40"
                          >
                            ↑
                          </button>
                          <button
                            type="button"
                            disabled={isPending || idx === taxonomyItems.length - 1}
                            aria-label="Move down"
                            onClick={() =>
                              moveOrder(
                                taxonomyEntity,
                                taxonomyItems.map((x) => x.id),
                                idx,
                                1,
                              )
                            }
                            className="rounded border border-slate-200 px-1.5 py-1 text-xs text-slate-600 hover:bg-slate-50 disabled:opacity-40"
                          >
                            ↓
                          </button>
                          <button
                            type="button"
                            disabled={isPending}
                            onClick={() =>
                              setTaxonomyDraft({
                                id: item.id,
                                name: item.name,
                                slug: item.slug,
                                icon: item.icon,
                                translations: item.translations,
                                isEnabled: item.isEnabled,
                                sortOrder: String(item.sortOrder),
                              })
                            }
                            className="rounded border border-slate-200 px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            disabled={isPending}
                            onClick={() => deleteRecord(taxonomyEntity, item.id, item.name)}
                            className="rounded border border-rose-200 px-2 py-1 text-xs font-medium text-rose-700 hover:bg-rose-50"
                          >
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          ) : null}

          {activeTab === "features" ? (
            <table className="min-w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-semibold">Feature</th>
                  <th className="px-4 py-3 font-semibold">Kind</th>
                  <th className="px-4 py-3 font-semibold">Slug</th>
                  <th className="px-4 py-3 font-semibold">Order</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredFeatures.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                      No features found.
                    </td>
                  </tr>
                ) : (
                  filteredFeatures.map((item) => (
                    <tr key={item.id} className="border-t border-slate-100">
                      <td className="px-4 py-3">
                        <span className="inline-flex items-center gap-2 font-medium text-slate-900">
                          <MaterialIcon name={item.icon} className="!text-[18px] text-slate-600" />
                          {item.name}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
                          {SERVICE_FEATURE_KIND_LABELS[item.kind]}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-500">{item.slug}</td>
                      <td className="px-4 py-3 text-slate-600">{item.sortOrder}</td>
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          disabled={isPending}
                          onClick={() => toggleEnabled("feature", item.id, !item.isEnabled)}
                          className={`inline-flex rounded-md px-2 py-0.5 text-xs font-semibold ${
                            item.isEnabled
                              ? "bg-emerald-50 text-emerald-700"
                              : "bg-slate-100 text-slate-600"
                          }`}
                        >
                          {item.isEnabled ? "Enabled" : "Disabled"}
                        </button>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            disabled={isPending}
                            onClick={() =>
                              setFeatureDraft({
                                id: item.id,
                                kind: item.kind,
                                name: item.name,
                                slug: item.slug,
                                icon: item.icon,
                                translations: item.translations,
                                isEnabled: item.isEnabled,
                                sortOrder: String(item.sortOrder),
                              })
                            }
                            className="rounded border border-slate-200 px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            disabled={isPending}
                            onClick={() => deleteRecord("feature", item.id, item.name)}
                            className="rounded border border-rose-200 px-2 py-1 text-xs font-medium text-rose-700 hover:bg-rose-50"
                          >
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          ) : null}

          {activeTab === "policies" ? (
            <table className="min-w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-semibold">Policy</th>
                  <th className="px-4 py-3 font-semibold">Refundability</th>
                  <th className="px-4 py-3 font-semibold">Free Window</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredPolicies.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                      No cancellation policies found.
                    </td>
                  </tr>
                ) : (
                  filteredPolicies.map((item: CmsCancellationPolicy) => (
                    <tr key={item.id} className="border-t border-slate-100">
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900">{item.name}</div>
                        {item.summary ? (
                          <div className="text-xs text-slate-500">{item.summary}</div>
                        ) : null}
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {item.isRefundable ? "Refundable" : "Non-refundable"}
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {item.freeCancelHours != null ? `${item.freeCancelHours}h` : "—"}
                      </td>
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          disabled={isPending}
                          onClick={() =>
                            toggleEnabled("cancellation_policy", item.id, !item.isEnabled)
                          }
                          className={`inline-flex rounded-md px-2 py-0.5 text-xs font-semibold ${
                            item.isEnabled
                              ? "bg-emerald-50 text-emerald-700"
                              : "bg-slate-100 text-slate-600"
                          }`}
                        >
                          {item.isEnabled ? "Enabled" : "Disabled"}
                        </button>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            disabled={isPending}
                            onClick={() =>
                              setPolicyDraft({
                                id: item.id,
                                name: item.name,
                                slug: item.slug,
                                isRefundable: item.isRefundable,
                                freeCancelHours:
                                  item.freeCancelHours != null
                                    ? String(item.freeCancelHours)
                                    : "",
                                summary: item.summary,
                                translations: item.translations,
                                isEnabled: item.isEnabled,
                                sortOrder: String(item.sortOrder),
                              })
                            }
                            className="rounded border border-slate-200 px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            disabled={isPending}
                            onClick={() =>
                              deleteRecord("cancellation_policy", item.id, item.name)
                            }
                            className="rounded border border-rose-200 px-2 py-1 text-xs font-medium text-rose-700 hover:bg-rose-50"
                          >
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          ) : null}

          {activeTab === "guideLanguages" ? (
            <table className="min-w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-semibold">Language</th>
                  <th className="px-4 py-3 font-semibold">Code</th>
                  <th className="px-4 py-3 font-semibold">Native</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredGuideLanguages.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                      No guide languages found.
                    </td>
                  </tr>
                ) : (
                  filteredGuideLanguages.map((item: CmsGuideLanguage) => (
                    <tr key={item.id} className="border-t border-slate-100">
                      <td className="px-4 py-3 font-medium text-slate-900">{item.name}</td>
                      <td className="px-4 py-3 font-mono text-xs uppercase text-slate-600">
                        {item.code}
                      </td>
                      <td className="px-4 py-3 text-slate-600">{item.nativeName || "—"}</td>
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          disabled={isPending}
                          onClick={() =>
                            toggleEnabled("guide_language", item.id, !item.isEnabled)
                          }
                          className={`inline-flex rounded-md px-2 py-0.5 text-xs font-semibold ${
                            item.isEnabled
                              ? "bg-emerald-50 text-emerald-700"
                              : "bg-slate-100 text-slate-600"
                          }`}
                        >
                          {item.isEnabled ? "Enabled" : "Disabled"}
                        </button>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            disabled={isPending}
                            onClick={() =>
                              setGuideLangDraft({
                                id: item.id,
                                code: item.code,
                                name: item.name,
                                nativeName: item.nativeName,
                                translations: item.translations,
                                isEnabled: item.isEnabled,
                                sortOrder: String(item.sortOrder),
                              })
                            }
                            className="rounded border border-slate-200 px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            disabled={isPending}
                            onClick={() =>
                              deleteRecord("guide_language", item.id, item.name)
                            }
                            className="rounded border border-rose-200 px-2 py-1 text-xs font-medium text-rose-700 hover:bg-rose-50"
                          >
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          ) : null}

          {activeTab === "pickupLocations" ? (
            <table className="min-w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-semibold">Pickup Location</th>
                  <th className="px-4 py-3 font-semibold">Destination</th>
                  <th className="px-4 py-3 font-semibold">Address</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredPickups.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                      No pickup locations found.
                    </td>
                  </tr>
                ) : (
                  filteredPickups.map((item: CmsPickupLocation) => {
                    const dest = item.destinationId
                      ? destinationById.get(item.destinationId)
                      : null;
                    return (
                      <tr key={item.id} className="border-t border-slate-100">
                        <td className="px-4 py-3">
                          <div className="font-medium text-slate-900">{item.name}</div>
                          <div className="font-mono text-xs text-slate-400">{item.slug}</div>
                        </td>
                        <td className="px-4 py-3 text-slate-600">{dest?.name ?? "—"}</td>
                        <td className="px-4 py-3 text-slate-600">
                          <div>{item.address || "—"}</div>
                          {item.instructions ? (
                            <div className="text-xs text-slate-400">{item.instructions}</div>
                          ) : null}
                        </td>
                        <td className="px-4 py-3">
                          <button
                            type="button"
                            disabled={isPending}
                            onClick={() =>
                              toggleEnabled("pickup_location", item.id, !item.isEnabled)
                            }
                            className={`inline-flex rounded-md px-2 py-0.5 text-xs font-semibold ${
                              item.isEnabled
                                ? "bg-emerald-50 text-emerald-700"
                                : "bg-slate-100 text-slate-600"
                            }`}
                          >
                            {item.isEnabled ? "Enabled" : "Disabled"}
                          </button>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap gap-1.5">
                            <button
                              type="button"
                              disabled={isPending}
                              onClick={() =>
                                setPickupDraft({
                                  id: item.id,
                                  name: item.name,
                                  slug: item.slug,
                                  destinationId: item.destinationId ?? "",
                                  address: item.address,
                                  instructions: item.instructions,
                                  translations: item.translations,
                                  isEnabled: item.isEnabled,
                                  sortOrder: String(item.sortOrder),
                                })
                              }
                              className="rounded border border-slate-200 px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              disabled={isPending}
                              onClick={() =>
                                deleteRecord("pickup_location", item.id, item.name)
                              }
                              className="rounded border border-rose-200 px-2 py-1 text-xs font-medium text-rose-700 hover:bg-rose-50"
                            >
                              Delete
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          ) : null}
        </div>
      </section>
    </div>
  );
}
