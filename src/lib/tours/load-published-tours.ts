import "server-only";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { unstable_cache } from "next/cache";
import {
  CMS_DESTINATIONS_CACHE_TAG,
  CMS_TOUR_MASTER_CACHE_TAG,
  CMS_TOURS_CACHE_TAG,
} from "@/lib/cms/public-cache-tags";
import { isTourDurationUnit } from "@/lib/cms/tours-content-validation";
import { getOptionalSupabasePublicEnv } from "@/lib/env";
import { buildPublicMediaUrl } from "@/lib/media/media-url";
import { getR2RuntimeConfig } from "@/lib/media/r2-config";
import type {
  PublishedCmsTourDetailRow,
  PublishedCmsTourFeature,
  PublishedCmsTourItineraryDay,
  PublishedCmsTourMedia,
  PublishedCmsTourRow,
  PublishedCmsTourVariation,
  PublishedCmsToursStatus,
  PublishedCmsVariantGroup,
  PublishedCmsVariantGroupMember,
} from "@/lib/tours/storefront-cms-tours";
import type { Database, Json } from "@/types/database.types";
import type { TranslationMap } from "@/types/translations";

export type PublishedCmsToursResult = {
  status: PublishedCmsToursStatus;
  tours: PublishedCmsTourRow[];
};

export type PublishedCmsTourDetailResult = {
  status: PublishedCmsToursStatus;
  tour: PublishedCmsTourDetailRow | null;
};

function isMissingSchemaError(
  error: { code?: string; message?: string } | null | undefined,
): boolean {
  if (!error) return false;
  const code = error.code ?? "";
  if (
    code === "42P01" ||
    code === "PGRST205" ||
    code === "42703" ||
    code === "PGRST204"
  ) {
    return true;
  }
  const msg = (error.message ?? "").toLowerCase();
  return (
    msg.includes("does not exist") ||
    msg.includes("could not find the table") ||
    msg.includes("could not find a relationship") ||
    msg.includes("schema cache")
  );
}

function parseTranslations(raw: Json | null | undefined): TranslationMap {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out: TranslationMap = {};
  for (const [locale, payload] of Object.entries(raw)) {
    if (payload && typeof payload === "object" && !Array.isArray(payload)) {
      out[locale] = payload as Record<string, unknown>;
    }
  }
  return out;
}

function parseStringArray(raw: Json | null | undefined): string[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((item): item is string => typeof item === "string");
}

function getPublicMediaBase(): string {
  const cfg = getR2RuntimeConfig();
  return cfg.ok ? cfg.config.publicUrl : "";
}

type RawJoinedVariation = {
  id: string;
  slug: string;
  name: string;
  description: string;
  sort_order: number;
  is_active: boolean;
  is_default: boolean;
  translations: Json;
  cms_media_assets: { object_key: string } | null;
};

type RawJoinedTour = {
  id: string;
  slug: string;
  title: string;
  short_description: string;
  duration_value: number | null;
  duration_unit: string;
  show_price_badge?: boolean;
  show_new_badge?: boolean;
  price_badge_text?: string;
  price_tooltip?: string;
  translations: Json;
  cms_destinations: {
    id: string;
    slug: string;
    name: string;
    translations: Json;
  } | null;
  cms_tour_categories: {
    id: string;
    slug: string;
    name: string;
    translations: Json;
  } | null;
  cms_tour_types: {
    id: string;
    slug: string;
    name: string;
    translations: Json;
  } | null;
  tour_media: Array<{
    is_primary: boolean;
    sort_order: number;
    alt_text: string;
    translations: Json;
    cms_media_assets: { object_key: string } | null;
  }> | null;
  tour_features: Array<{
    sort_order: number;
    cms_service_features: {
      kind: string;
      name: string;
      icon: string;
      translations: Json;
    } | null;
  }> | null;
  tour_variations?: RawJoinedVariation[] | null;
};

type RawJoinedTourDetail = RawJoinedTour & {
  full_description: string;
  highlights: Json;
  important_info: string;
  additional_info: string;
  seo_title?: string;
  seo_description?: string;
  cms_cancellation_policies: { summary: string } | null;
  tour_itinerary_days: Array<{
    day_number: number;
    title: string;
    description: string;
    activities: Json;
    translations: Json;
    sort_order: number;
  }> | null;
};

function mapJoinedTourRow(
  row: RawJoinedTour,
  publicBase: string,
): PublishedCmsTourRow {
  const media: PublishedCmsTourMedia[] = (row.tour_media ?? [])
    .map((m): PublishedCmsTourMedia | null => {
      const objectKey = m.cms_media_assets?.object_key;
      if (!objectKey) return null;
      return {
        url: buildPublicMediaUrl(objectKey, publicBase),
        isPrimary: Boolean(m.is_primary),
        sortOrder: m.sort_order,
        altText: m.alt_text ?? "",
        translations: parseTranslations(m.translations),
      };
    })
    .filter((m): m is PublishedCmsTourMedia => m !== null);

  const features: PublishedCmsTourFeature[] = (row.tour_features ?? [])
    .map((tf): PublishedCmsTourFeature | null => {
      const f = tf.cms_service_features;
      if (!f) return null;
      const kind =
        f.kind === "exclusion" || f.kind === "amenity" ? f.kind : "inclusion";
      return {
        kind,
        name: f.name,
        icon: f.icon,
        translations: parseTranslations(f.translations),
        sortOrder: tf.sort_order,
      };
    })
    .filter((f): f is PublishedCmsTourFeature => f !== null);

  const variations: PublishedCmsTourVariation[] = (row.tour_variations ?? []).map(
    (v) => {
      const objectKey = v.cms_media_assets?.object_key;
      return {
        id: v.id,
        slug: v.slug,
        name: v.name,
        description: v.description ?? "",
        imageUrl: objectKey ? buildPublicMediaUrl(objectKey, publicBase) : null,
        sortOrder: v.sort_order,
        isActive: v.is_active !== false,
        isDefault: Boolean(v.is_default),
        translations: parseTranslations(v.translations),
      };
    },
  );

  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    shortDescription: row.short_description ?? "",
    durationValue: row.duration_value ?? null,
    durationUnit: isTourDurationUnit(row.duration_unit)
      ? row.duration_unit
      : "hours",
    showPriceBadge: row.show_price_badge === true,
    showNewBadge: row.show_new_badge === true,
    priceBadgeText: (row.price_badge_text ?? "").trim(),
    priceTooltip: (row.price_tooltip ?? "").trim(),
    translations: parseTranslations(row.translations),
    destination: row.cms_destinations
      ? {
          id: row.cms_destinations.id,
          slug: row.cms_destinations.slug,
          name: row.cms_destinations.name,
          translations: parseTranslations(row.cms_destinations.translations),
        }
      : null,
    category: row.cms_tour_categories
      ? {
          id: row.cms_tour_categories.id,
          slug: row.cms_tour_categories.slug,
          name: row.cms_tour_categories.name,
          translations: parseTranslations(row.cms_tour_categories.translations),
        }
      : null,
    tourType: row.cms_tour_types
      ? {
          id: row.cms_tour_types.id,
          slug: row.cms_tour_types.slug,
          name: row.cms_tour_types.name,
          translations: parseTranslations(row.cms_tour_types.translations),
        }
      : null,
    media,
    features,
    variations,
  };
}

type RawVariantGroupMemberJoin = {
  group_id: string;
  tour_id: string;
  pill_label: string;
  translations: Json;
  sort_order: number;
  is_primary: boolean;
  legacy_variation_slug: string | null;
  tours: {
    id: string;
    slug: string;
    title: string;
    status: string;
    translations: Json;
    tour_media: Array<{
      is_primary: boolean;
      sort_order: number;
      cms_media_assets: { object_key: string } | null;
    }> | null;
  } | null;
};

async function loadPublishedVariantGroupsByTourIds(
  supabase: SupabaseClient<Database>,
  tourIds: readonly string[],
  publicBase: string,
): Promise<Map<string, PublishedCmsVariantGroup>> {
  const result = new Map<string, PublishedCmsVariantGroup>();
  if (tourIds.length === 0) return result;

  try {
    const { data: membershipRows, error: memErr } = await supabase
      .from("tour_variant_group_members")
      .select("group_id, tour_id")
      .in("tour_id", [...tourIds]);

    if (memErr || !membershipRows || membershipRows.length === 0) {
      return result;
    }

    const groupIds = Array.from(
      new Set(membershipRows.map((row) => row.group_id)),
    );

    const { data: siblingRows, error: sibErr } = await supabase
      .from("tour_variant_group_members")
      .select(
        `
        group_id,
        tour_id,
        pill_label,
        translations,
        sort_order,
        is_primary,
        legacy_variation_slug,
        tours:tour_id (
          id,
          slug,
          title,
          status,
          translations,
          tour_media (
            is_primary,
            sort_order,
            cms_media_assets:media_asset_id ( object_key )
          )
        )
      `,
      )
      .in("group_id", groupIds)
      .order("sort_order", { ascending: true });

    if (sibErr || !siblingRows) {
      return result;
    }

    const grouped = new Map<string, PublishedCmsVariantGroupMember[]>();
    for (const raw of siblingRows as unknown as RawVariantGroupMemberJoin[]) {
      const siblingTour = raw.tours;
      if (!siblingTour || siblingTour.status !== "published") continue;

      const orderedMedia = [...(siblingTour.tour_media ?? [])]
        .filter((m) => Boolean(m.cms_media_assets?.object_key))
        .sort(
          (a, b) =>
            Number(b.is_primary) - Number(a.is_primary) ||
            a.sort_order - b.sort_order,
        );
      const firstKey = orderedMedia[0]?.cms_media_assets?.object_key ?? null;

      const member: PublishedCmsVariantGroupMember = {
        tourId: siblingTour.id,
        slug: siblingTour.slug,
        title: siblingTour.title,
        titleTranslations: parseTranslations(siblingTour.translations),
        pillLabel: raw.pill_label,
        pillTranslations: parseTranslations(raw.translations),
        sortOrder: raw.sort_order,
        isPrimary: Boolean(raw.is_primary),
        imageUrl: firstKey ? buildPublicMediaUrl(firstKey, publicBase) : null,
        legacyVariationSlug: raw.legacy_variation_slug ?? null,
      };

      const list = grouped.get(raw.group_id) ?? [];
      list.push(member);
      grouped.set(raw.group_id, list);
    }

    for (const row of membershipRows) {
      const members = grouped.get(row.group_id);
      if (members && members.length >= 2) {
        result.set(row.tour_id, {
          groupId: row.group_id,
          members,
        });
      }
    }
  } catch {
    // Graceful degradation if variant group tables are not yet applied on live DB
  }

  return result;
}

/**
 * Load published CMS tours for storefront cards using the caller/anon SSR client.
 * Never uses service_role; RLS guarantees only `status = 'published'` rows are visible.
 * Returns explicit status so callers never silently replace DB errors or empty states with mock data.
 */
export async function loadPublishedCmsTours(
  supabase: SupabaseClient<Database> | null,
): Promise<PublishedCmsToursResult> {
  if (!supabase) {
    return { status: "unconfigured", tours: [] };
  }

  try {
    const { data, error } = await supabase
      .from("tours")
      .select(
        `
        id,
        slug,
        title,
        short_description,
        duration_value,
        duration_unit,
        show_price_badge,
        show_new_badge,
        price_badge_text,
        price_tooltip,
        translations,
        cms_destinations:destination_id ( id, slug, name, translations ),
        cms_tour_categories:category_id ( id, slug, name, translations ),
        cms_tour_types:tour_type_id ( id, slug, name, translations ),
        tour_media (
          is_primary,
          sort_order,
          alt_text,
          translations,
          cms_media_assets:media_asset_id ( object_key )
        ),
        tour_features (
          sort_order,
          cms_service_features:feature_id ( kind, name, icon, translations )
        ),
        tour_variations (
          id,
          slug,
          name,
          description,
          sort_order,
          is_active,
          is_default,
          translations,
          cms_media_assets:media_asset_id ( object_key )
        )
      `,
      )
      .eq("status", "published")
      .order("published_at", { ascending: false, nullsFirst: false })
      .order("updated_at", { ascending: false })
      .limit(50);

    if (error) {
      return {
        status: isMissingSchemaError(error) ? "migration_pending" : "error",
        tours: [],
      };
    }

    if (!data) {
      return { status: "error", tours: [] };
    }

    const publicBase = getPublicMediaBase();
    const rows = data as unknown as RawJoinedTour[];
    const mapped = rows.map((row) => mapJoinedTourRow(row, publicBase));
    const variantGroups = await loadPublishedVariantGroupsByTourIds(
      supabase,
      mapped.map((t) => t.id),
      publicBase,
    );
    const tours = mapped.map((t) => ({
      ...t,
      variantGroup: variantGroups.get(t.id) ?? null,
    }));

    return { status: "ok", tours };
  } catch {
    return { status: "error", tours: [] };
  }
}

/**
 * Short-lived cross-request cache for genuinely public, cookie-independent
 * published CMS tours + variant groups (never includes private prices or user
 * context). Transient DB errors throw inside the cache callback so they are
 * never cached, and are converted back to `{ status: "error", tours: [] }`.
 * Invalidated immediately on tour/variant/master-data/destination CMS mutations.
 */
const getCrossRequestPublishedCmsTours = unstable_cache(
  async (): Promise<PublishedCmsToursResult> => {
    const env = getOptionalSupabasePublicEnv();
    if (!env) {
      return { status: "unconfigured", tours: [] };
    }
    const client = createClient<Database>(env.supabaseUrl, env.supabaseAnonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const res = await loadPublishedCmsTours(client);
    if (res.status === "error") {
      throw new Error("Transient published tours read error");
    }
    return res;
  },
  ["cms-published-tours-public-v1"],
  {
    revalidate: 60,
    tags: [
      CMS_TOURS_CACHE_TAG,
      CMS_TOUR_MASTER_CACHE_TAG,
      CMS_DESTINATIONS_CACHE_TAG,
    ],
  },
);

export async function loadCachedPublishedCmsTours(): Promise<PublishedCmsToursResult> {
  if (!getOptionalSupabasePublicEnv()) {
    return { status: "unconfigured", tours: [] };
  }
  try {
    return await getCrossRequestPublishedCmsTours();
  } catch {
    return { status: "error", tours: [] };
  }
}

/**
 * Load a single published CMS tour by slug for `/tours/[slug]` using the caller/anon SSR client.
 * Never exposes draft or archived tours.
 */
export async function loadPublishedCmsTourBySlug(
  supabase: SupabaseClient<Database> | null,
  slug: string,
): Promise<PublishedCmsTourDetailResult> {
  if (!supabase) {
    return { status: "unconfigured", tour: null };
  }

  const normalizedSlug = slug.trim().toLowerCase();
  if (!normalizedSlug) {
    return { status: "ok", tour: null };
  }

  try {
    const { data, error } = await supabase
      .from("tours")
      .select(
        `
        id,
        slug,
        title,
        short_description,
        full_description,
        highlights,
        duration_value,
        duration_unit,
        show_price_badge,
        show_new_badge,
        price_badge_text,
        price_tooltip,
        important_info,
        additional_info,
        seo_title,
        seo_description,
        translations,
        cms_destinations:destination_id ( id, slug, name, translations ),
        cms_tour_categories:category_id ( id, slug, name, translations ),
        cms_tour_types:tour_type_id ( id, slug, name, translations ),
        cms_cancellation_policies:cancellation_policy_id ( summary ),
        tour_media (
          is_primary,
          sort_order,
          alt_text,
          translations,
          cms_media_assets:media_asset_id ( object_key )
        ),
        tour_features (
          sort_order,
          cms_service_features:feature_id ( kind, name, icon, translations )
        ),
        tour_itinerary_days (
          day_number,
          title,
          description,
          activities,
          translations,
          sort_order
        ),
        tour_variations (
          id,
          slug,
          name,
          description,
          sort_order,
          is_active,
          is_default,
          translations,
          cms_media_assets:media_asset_id ( object_key )
        )
      `,
      )
      .eq("status", "published")
      .eq("slug", normalizedSlug)
      .maybeSingle();

    if (error) {
      return {
        status: isMissingSchemaError(error) ? "migration_pending" : "error",
        tour: null,
      };
    }

    if (!data) {
      return { status: "ok", tour: null };
    }

    const publicBase = getPublicMediaBase();
    const row = data as unknown as RawJoinedTourDetail;
    const base = mapJoinedTourRow(row, publicBase);
    const variantGroups = await loadPublishedVariantGroupsByTourIds(
      supabase,
      [base.id],
      publicBase,
    );

    const itineraryDays: PublishedCmsTourItineraryDay[] = (
      row.tour_itinerary_days ?? []
    ).map((d) => ({
      dayNumber: d.day_number,
      title: d.title,
      description: d.description ?? "",
      activities: parseStringArray(d.activities),
      translations: parseTranslations(d.translations),
      sortOrder: d.sort_order,
    }));

    return {
      status: "ok",
      tour: {
        ...base,
        variantGroup: variantGroups.get(base.id) ?? null,
        fullDescription: row.full_description ?? "",
        highlights: parseStringArray(row.highlights),
        importantInfo: row.important_info ?? "",
        additionalInfo: row.additional_info ?? "",
        seoTitle: row.seo_title ?? "",
        seoDescription: row.seo_description ?? "",
        cancellationPolicySummary: row.cms_cancellation_policies?.summary ?? "",
        itineraryDays,
      },
    };
  } catch {
    return { status: "error", tour: null };
  }
}
