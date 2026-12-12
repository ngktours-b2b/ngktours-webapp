import { isValidTourMasterIcon } from "@/lib/cms/tours-master-icons";
import { isValidSlug, toKebabSlug } from "@/lib/media/object-keys";
import { parseUuid, type ValidationResult } from "@/lib/validation/cms";
import { parseTranslationMap } from "@/lib/validation/translations";
import {
  DESTINATION_TYPES,
  SERVICE_FEATURE_KINDS,
  TOUR_MASTER_ENTITIES,
  TOUR_TAXONOMY_ENTITIES,
  type DestinationType,
  type ServiceFeatureKind,
  type TourMasterEntity,
  type TourTaxonomyEntity,
} from "@/types/tours-master";
import type {
  TranslatableFieldRegistry,
  TranslationMap,
} from "@/types/translations";

export const DESTINATION_TRANSLATION_REGISTRY: TranslatableFieldRegistry = {
  module: "cms_destination",
  fields: [
    {
      key: "name",
      label: "Destination Name",
      input: "text",
      requiredForCompleteness: true,
      maxLength: 120,
    },
  ],
};

export const TAXONOMY_TRANSLATION_REGISTRY: TranslatableFieldRegistry = {
  module: "cms_tour_taxonomy",
  fields: [
    {
      key: "name",
      label: "Name",
      input: "text",
      requiredForCompleteness: true,
      maxLength: 120,
    },
  ],
};

export const CANCELLATION_POLICY_TRANSLATION_REGISTRY: TranslatableFieldRegistry = {
  module: "cms_cancellation_policy",
  fields: [
    {
      key: "name",
      label: "Policy Name",
      input: "text",
      requiredForCompleteness: true,
      maxLength: 140,
    },
    {
      key: "summary",
      label: "Policy Summary",
      input: "textarea",
      requiredForCompleteness: false,
      maxLength: 600,
    },
  ],
};

export const GUIDE_LANGUAGE_TRANSLATION_REGISTRY: TranslatableFieldRegistry = {
  module: "cms_guide_language",
  fields: [
    {
      key: "name",
      label: "Language Name",
      input: "text",
      requiredForCompleteness: true,
      maxLength: 100,
    },
  ],
};

export const PICKUP_LOCATION_TRANSLATION_REGISTRY: TranslatableFieldRegistry = {
  module: "cms_pickup_location",
  fields: [
    {
      key: "name",
      label: "Location Name",
      input: "text",
      requiredForCompleteness: true,
      maxLength: 160,
    },
    {
      key: "address",
      label: "Address",
      input: "text",
      requiredForCompleteness: false,
      maxLength: 300,
    },
    {
      key: "instructions",
      label: "Meeting Instructions",
      input: "textarea",
      requiredForCompleteness: false,
      maxLength: 600,
    },
  ],
};

const GUIDE_LANG_CODE_RE = /^[a-z]{2,3}(?:-[a-z0-9]{2,8})?$/;

export function isDestinationType(value: string): value is DestinationType {
  return (DESTINATION_TYPES as readonly string[]).includes(value);
}

export function isServiceFeatureKind(value: string): value is ServiceFeatureKind {
  return (SERVICE_FEATURE_KINDS as readonly string[]).includes(value);
}

export function isTourTaxonomyEntity(value: string): value is TourTaxonomyEntity {
  return (TOUR_TAXONOMY_ENTITIES as readonly string[]).includes(value);
}

export function isTourMasterEntity(value: string): value is TourMasterEntity {
  return (TOUR_MASTER_ENTITIES as readonly string[]).includes(value);
}

function parseOptionalUuid(
  value: string | null | undefined,
  label: string,
): ValidationResult<string | null> {
  if (value === null || value === undefined || value.trim() === "") {
    return { ok: true, data: null };
  }
  return parseUuid(value, label);
}

function parseSortOrder(value: unknown, fallback = 100): ValidationResult<number> {
  if (value === undefined || value === null || value === "") {
    return { ok: true, data: fallback };
  }
  const num =
    typeof value === "number"
      ? value
      : typeof value === "string"
        ? Number.parseInt(value, 10)
        : Number.NaN;
  if (!Number.isFinite(num) || num < 0 || num > 100000) {
    return { ok: false, error: "Sort order must be a number between 0 and 100000." };
  }
  return { ok: true, data: Math.trunc(num) };
}

function parseIcon(value: string | null | undefined, fallback: string): ValidationResult<string> {
  const normalized = (value ?? "").trim().toLowerCase() || fallback;
  if (!isValidTourMasterIcon(normalized)) {
    return { ok: false, error: "Please choose a valid icon from the allowlist." };
  }
  return { ok: true, data: normalized };
}

export type ValidatedTaxonomyInput = {
  entity: TourTaxonomyEntity;
  id: string | null;
  slug: string;
  name: string;
  icon: string;
  translations: TranslationMap;
  isEnabled: boolean;
  sortOrder: number;
};

export function validateTourTaxonomyInput(input: {
  entity: string;
  id?: string | null;
  slug?: string | null;
  name?: string | null;
  icon?: string | null;
  translations?: unknown;
  isEnabled?: boolean;
  sortOrder?: number | string;
}): ValidationResult<ValidatedTaxonomyInput> {
  if (!isTourTaxonomyEntity(input.entity)) {
    return { ok: false, error: "Invalid taxonomy type." };
  }

  const id = parseOptionalUuid(input.id, "Record id");
  if (!id.ok) return id;

  const name = (input.name ?? "").trim();
  if (name.length < 2 || name.length > 120) {
    return { ok: false, error: "Name must be between 2 and 120 characters." };
  }

  const slug = toKebabSlug((input.slug ?? "").trim() || name, 80);
  if (!isValidSlug(slug) || slug.length < 2) {
    return { ok: false, error: "Slug must be a valid kebab-case value." };
  }

  const defaultIcon =
    input.entity === "category"
      ? "category"
      : input.entity === "type"
        ? "tour"
        : "auto_awesome";
  const icon = parseIcon(input.icon, defaultIcon);
  if (!icon.ok) return icon;

  const translations = parseTranslationMap(input.translations, {
    registry: TAXONOMY_TRANSLATION_REGISTRY,
  });
  if (!translations.ok) return translations;

  const sortOrder = parseSortOrder(input.sortOrder);
  if (!sortOrder.ok) return sortOrder;

  return {
    ok: true,
    data: {
      entity: input.entity,
      id: id.data,
      slug,
      name,
      icon: icon.data,
      translations: translations.data,
      isEnabled: input.isEnabled !== false,
      sortOrder: sortOrder.data,
    },
  };
}

export type ValidatedServiceFeatureInput = {
  id: string | null;
  kind: ServiceFeatureKind;
  slug: string;
  name: string;
  icon: string;
  translations: TranslationMap;
  isEnabled: boolean;
  sortOrder: number;
};

export function validateServiceFeatureInput(input: {
  id?: string | null;
  kind?: string | null;
  slug?: string | null;
  name?: string | null;
  icon?: string | null;
  translations?: unknown;
  isEnabled?: boolean;
  sortOrder?: number | string;
}): ValidationResult<ValidatedServiceFeatureInput> {
  const id = parseOptionalUuid(input.id, "Feature id");
  if (!id.ok) return id;

  const kindRaw = (input.kind ?? "").trim().toLowerCase();
  if (!isServiceFeatureKind(kindRaw)) {
    return { ok: false, error: "Feature kind must be inclusion, exclusion, or amenity." };
  }

  const name = (input.name ?? "").trim();
  if (name.length < 2 || name.length > 120) {
    return { ok: false, error: "Feature name must be between 2 and 120 characters." };
  }

  const slug = toKebabSlug((input.slug ?? "").trim() || name, 80);
  if (!isValidSlug(slug) || slug.length < 2) {
    return { ok: false, error: "Slug must be a valid kebab-case value." };
  }

  const defaultIcon =
    kindRaw === "exclusion" ? "cancel" : kindRaw === "amenity" ? "star" : "check_circle";
  const icon = parseIcon(input.icon, defaultIcon);
  if (!icon.ok) return icon;

  const translations = parseTranslationMap(input.translations, {
    registry: TAXONOMY_TRANSLATION_REGISTRY,
  });
  if (!translations.ok) return translations;

  const sortOrder = parseSortOrder(input.sortOrder);
  if (!sortOrder.ok) return sortOrder;

  return {
    ok: true,
    data: {
      id: id.data,
      kind: kindRaw,
      slug,
      name,
      icon: icon.data,
      translations: translations.data,
      isEnabled: input.isEnabled !== false,
      sortOrder: sortOrder.data,
    },
  };
}

export type ValidatedCancellationPolicyInput = {
  id: string | null;
  slug: string;
  name: string;
  freeCancelHours: number | null;
  isRefundable: boolean;
  summary: string;
  translations: TranslationMap;
  isEnabled: boolean;
  sortOrder: number;
};

export function validateCancellationPolicyInput(input: {
  id?: string | null;
  slug?: string | null;
  name?: string | null;
  freeCancelHours?: number | string | null;
  isRefundable?: boolean;
  summary?: string | null;
  translations?: unknown;
  isEnabled?: boolean;
  sortOrder?: number | string;
}): ValidationResult<ValidatedCancellationPolicyInput> {
  const id = parseOptionalUuid(input.id, "Policy id");
  if (!id.ok) return id;

  const name = (input.name ?? "").trim();
  if (name.length < 2 || name.length > 140) {
    return { ok: false, error: "Policy name must be between 2 and 140 characters." };
  }

  const slug = toKebabSlug((input.slug ?? "").trim() || name, 80);
  if (!isValidSlug(slug) || slug.length < 2) {
    return { ok: false, error: "Slug must be a valid kebab-case value." };
  }

  const isRefundable = input.isRefundable !== false;
  let freeCancelHours: number | null = null;
  if (
    isRefundable &&
    input.freeCancelHours !== null &&
    input.freeCancelHours !== undefined &&
    String(input.freeCancelHours).trim() !== ""
  ) {
    const parsed =
      typeof input.freeCancelHours === "number"
        ? input.freeCancelHours
        : Number.parseInt(String(input.freeCancelHours), 10);
    if (!Number.isFinite(parsed) || parsed < 0 || parsed > 8760) {
      return {
        ok: false,
        error: "Free cancellation window must be between 0 and 8760 hours.",
      };
    }
    freeCancelHours = Math.trunc(parsed);
  }

  const summary = (input.summary ?? "").trim();
  if (summary.length > 600) {
    return { ok: false, error: "Policy summary must be 600 characters or fewer." };
  }

  const translations = parseTranslationMap(input.translations, {
    registry: CANCELLATION_POLICY_TRANSLATION_REGISTRY,
  });
  if (!translations.ok) return translations;

  const sortOrder = parseSortOrder(input.sortOrder);
  if (!sortOrder.ok) return sortOrder;

  return {
    ok: true,
    data: {
      id: id.data,
      slug,
      name,
      freeCancelHours,
      isRefundable,
      summary,
      translations: translations.data,
      isEnabled: input.isEnabled !== false,
      sortOrder: sortOrder.data,
    },
  };
}

export type ValidatedGuideLanguageInput = {
  id: string | null;
  code: string;
  name: string;
  nativeName: string;
  translations: TranslationMap;
  isEnabled: boolean;
  sortOrder: number;
};

export function validateGuideLanguageInput(input: {
  id?: string | null;
  code?: string | null;
  name?: string | null;
  nativeName?: string | null;
  translations?: unknown;
  isEnabled?: boolean;
  sortOrder?: number | string;
}): ValidationResult<ValidatedGuideLanguageInput> {
  const id = parseOptionalUuid(input.id, "Guide language id");
  if (!id.ok) return id;

  const code = (input.code ?? "").trim().toLowerCase();
  if (!GUIDE_LANG_CODE_RE.test(code)) {
    return {
      ok: false,
      error: "Language code must be a valid ISO code (for example en, ar, fr, zh-cn).",
    };
  }

  const name = (input.name ?? "").trim();
  if (name.length < 2 || name.length > 100) {
    return { ok: false, error: "Language name must be between 2 and 100 characters." };
  }

  const nativeName = (input.nativeName ?? "").trim();
  if (nativeName.length > 100) {
    return { ok: false, error: "Native name must be 100 characters or fewer." };
  }

  const translations = parseTranslationMap(input.translations, {
    registry: GUIDE_LANGUAGE_TRANSLATION_REGISTRY,
  });
  if (!translations.ok) return translations;

  const sortOrder = parseSortOrder(input.sortOrder);
  if (!sortOrder.ok) return sortOrder;

  return {
    ok: true,
    data: {
      id: id.data,
      code,
      name,
      nativeName,
      translations: translations.data,
      isEnabled: input.isEnabled !== false,
      sortOrder: sortOrder.data,
    },
  };
}

export type ValidatedPickupLocationInput = {
  id: string | null;
  slug: string;
  name: string;
  destinationId: string | null;
  address: string;
  instructions: string;
  translations: TranslationMap;
  isEnabled: boolean;
  sortOrder: number;
};

export function validatePickupLocationInput(input: {
  id?: string | null;
  slug?: string | null;
  name?: string | null;
  destinationId?: string | null;
  address?: string | null;
  instructions?: string | null;
  translations?: unknown;
  isEnabled?: boolean;
  sortOrder?: number | string;
}): ValidationResult<ValidatedPickupLocationInput> {
  const id = parseOptionalUuid(input.id, "Pickup location id");
  if (!id.ok) return id;

  const name = (input.name ?? "").trim();
  if (name.length < 2 || name.length > 160) {
    return { ok: false, error: "Pickup location name must be between 2 and 160 characters." };
  }

  const slug = toKebabSlug((input.slug ?? "").trim() || name, 80);
  if (!isValidSlug(slug) || slug.length < 2) {
    return { ok: false, error: "Slug must be a valid kebab-case value." };
  }

  const destinationId = parseOptionalUuid(input.destinationId, "Destination");
  if (!destinationId.ok) return destinationId;

  const address = (input.address ?? "").trim();
  if (address.length > 300) {
    return { ok: false, error: "Address must be 300 characters or fewer." };
  }

  const instructions = (input.instructions ?? "").trim();
  if (instructions.length > 600) {
    return { ok: false, error: "Instructions must be 600 characters or fewer." };
  }

  const translations = parseTranslationMap(input.translations, {
    registry: PICKUP_LOCATION_TRANSLATION_REGISTRY,
  });
  if (!translations.ok) return translations;

  const sortOrder = parseSortOrder(input.sortOrder);
  if (!sortOrder.ok) return sortOrder;

  return {
    ok: true,
    data: {
      id: id.data,
      slug,
      name,
      destinationId: destinationId.data,
      address,
      instructions,
      translations: translations.data,
      isEnabled: input.isEnabled !== false,
      sortOrder: sortOrder.data,
    },
  };
}

export function validateDestinationHierarchyNoCycle(
  destinationId: string | null,
  parentId: string | null,
  parentById: ReadonlyMap<string, string | null>,
): ValidationResult<string | null> {
  if (!parentId) {
    return { ok: true, data: null };
  }
  if (destinationId && parentId === destinationId) {
    return { ok: false, error: "A destination cannot be its own parent." };
  }
  let cursor: string | null = parentId;
  let depth = 0;
  while (cursor) {
    depth += 1;
    if (depth > 16) {
      return { ok: false, error: "Destination hierarchy exceeds maximum depth." };
    }
    if (destinationId && cursor === destinationId) {
      return { ok: false, error: "Selected parent would create a circular hierarchy." };
    }
    cursor = parentById.get(cursor) ?? null;
  }
  return { ok: true, data: parentId };
}
