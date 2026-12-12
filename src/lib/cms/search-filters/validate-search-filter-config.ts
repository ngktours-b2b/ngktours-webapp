import type { ValidationResult } from "@/lib/validation/cms";
import {
  SEARCH_FILTER_FIELD_KEY_MAX_LENGTH,
  SEARCH_FILTER_LABEL_MAX_LENGTH,
  SEARCH_FILTER_LOCALE_KEY_MAX_LENGTH,
  SEARCH_FILTER_MAX_FIELDS_PER_AREA,
  SEARCH_FILTER_OPTION_VALUE_MAX_LENGTH,
  SEARCH_FILTER_SERVICE_KEYS,
  SEARCH_FILTER_SORT_ORDER_MAX,
  isSearchFilterServiceKey,
} from "@/lib/cms/search-filters/constants";
import { normalizeSearchFilterIcon } from "@/lib/cms/search-filters/icons";
import { getSearchFilterFieldMeta } from "@/lib/cms/search-filters/registry";
import {
  SEARCH_FILTER_CONFIG_VERSION,
  type SearchFilterArea,
  type SearchFilterConfig,
  type SearchFilterFieldConfig,
  type SearchFilterHeroTabConfig,
  type SearchFilterLabelMap,
  type SearchFilterOption,
  type SearchFilterServiceConfig,
  type SearchFilterServiceKey,
} from "@/types/search-filters";

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseLabelMap(
  raw: unknown,
  ctx: string,
): ValidationResult<SearchFilterLabelMap> {
  if (!isPlainObject(raw)) {
    return { ok: false, error: `${ctx}: label must be an object with locale keys.` };
  }

  const enRaw = raw.en;
  const en = typeof enRaw === "string" ? enRaw.trim() : "";
  if (!en || en.length > SEARCH_FILTER_LABEL_MAX_LENGTH) {
    return {
      ok: false,
      error: `${ctx}: label.en is required (1–${SEARCH_FILTER_LABEL_MAX_LENGTH} chars).`,
    };
  }

  const result: SearchFilterLabelMap = {};
  for (const [localeRaw, valueRaw] of Object.entries(raw)) {
    if (localeRaw.length > SEARCH_FILTER_LOCALE_KEY_MAX_LENGTH) {
      return { ok: false, error: `${ctx}: locale key too long.` };
    }
    if (typeof valueRaw !== "string") {
      return {
        ok: false,
        error: `${ctx}: label values must be strings.`,
      };
    }
    const value = valueRaw.trim();
    if (!value || value.length > SEARCH_FILTER_LABEL_MAX_LENGTH) {
      return {
        ok: false,
        error: `${ctx}: label values must be 1–${SEARCH_FILTER_LABEL_MAX_LENGTH} chars.`,
      };
    }
    result[localeRaw] = value;
  }

  return { ok: true, data: result };
}

function parseOptions(
  raw: unknown,
  optionsEditable: boolean,
  maxOptions: number,
  ctx: string,
): ValidationResult<SearchFilterOption[] | undefined> {
  if (raw === undefined) {
    return { ok: true, data: undefined };
  }

  if (!optionsEditable) {
    return {
      ok: false,
      error: `${ctx}: options are not editable for this field.`,
    };
  }

  if (!Array.isArray(raw)) {
    return { ok: false, error: `${ctx}: options must be an array.` };
  }

  if (raw.length > maxOptions) {
    return {
      ok: false,
      error: `${ctx}: too many options (max ${maxOptions}).`,
    };
  }

  const seen = new Set<string>();
  const options: SearchFilterOption[] = [];

  for (const item of raw) {
    if (!isPlainObject(item)) {
      return { ok: false, error: `${ctx}: each option must be an object.` };
    }
    if (!("value" in item)) {
      return { ok: false, error: `${ctx}: option.value is required.` };
    }
    if (typeof item.value !== "string") {
      return { ok: false, error: `${ctx}: option.value must be a string.` };
    }
    const value = item.value;
    if (value.length > SEARCH_FILTER_OPTION_VALUE_MAX_LENGTH) {
      return { ok: false, error: `${ctx}: option.value too long.` };
    }
    if (seen.has(value)) {
      return {
        ok: false,
        error: `${ctx}: duplicate option value ${value}.`,
      };
    }
    seen.add(value);

    const label = parseLabelMap(item.label, `${ctx} option[${value}]`);
    if (!label.ok) {
      return label;
    }

    options.push({ value, label: label.data });
  }

  return { ok: true, data: options };
}

function parseFields(
  raw: unknown,
  service: SearchFilterServiceKey,
  area: SearchFilterArea,
  ctx: string,
): ValidationResult<SearchFilterFieldConfig[]> {
  if (!Array.isArray(raw)) {
    return { ok: false, error: `${ctx}: fields must be an array.` };
  }
  if (raw.length > SEARCH_FILTER_MAX_FIELDS_PER_AREA) {
    return { ok: false, error: `${ctx}: too many fields.` };
  }

  const seen = new Set<string>();
  const fields: SearchFilterFieldConfig[] = [];

  for (const item of raw) {
    if (!isPlainObject(item)) {
      return { ok: false, error: `${ctx}: field entries must be objects.` };
    }

    if ("required" in item) {
      return {
        ok: false,
        error: `${ctx}: field must not include operator-controlled required.`,
      };
    }

    const key =
      typeof item.key === "string" ? item.key.trim() : "";
    if (
      !key ||
      key.length > SEARCH_FILTER_FIELD_KEY_MAX_LENGTH
    ) {
      return { ok: false, error: `${ctx}: invalid field key.` };
    }

    const meta = getSearchFilterFieldMeta(service, area, key);
    if (!meta) {
      return {
        ok: false,
        error: `${ctx}: unknown field key ${key}.`,
      };
    }

    if (seen.has(key)) {
      return {
        ok: false,
        error: `${ctx}: duplicate field key ${key}.`,
      };
    }
    seen.add(key);

    if (typeof item.enabled !== "boolean") {
      return {
        ok: false,
        error: `${ctx}.${key}: enabled must be a boolean.`,
      };
    }

    if (meta.visibility === "always_visible" && item.enabled !== true) {
      return {
        ok: false,
        error: `${ctx}: field ${key} must remain enabled (always_visible).`,
      };
    }

    if (
      typeof item.sortOrder !== "number" ||
      !Number.isInteger(item.sortOrder) ||
      item.sortOrder < 0 ||
      item.sortOrder > SEARCH_FILTER_SORT_ORDER_MAX
    ) {
      return {
        ok: false,
        error: `${ctx}: field ${key} sortOrder out of range.`,
      };
    }

    const label = parseLabelMap(item.label, `${ctx}.${key}`);
    if (!label.ok) {
      return label;
    }

    const options = parseOptions(
      item.options,
      meta.optionsEditable,
      meta.maxOptions,
      `${ctx}.${key}`,
    );
    if (!options.ok) {
      return options;
    }

    const field: SearchFilterFieldConfig = {
      key,
      enabled: item.enabled,
      sortOrder: item.sortOrder,
      label: label.data,
    };
    if (options.data !== undefined) {
      field.options = options.data;
    }
    fields.push(field);
  }

  return { ok: true, data: fields };
}

function parseServiceConfig(
  raw: unknown,
  service: SearchFilterServiceKey,
): ValidationResult<SearchFilterServiceConfig> {
  if (!isPlainObject(raw)) {
    return {
      ok: false,
      error: `services.${service} must be an object.`,
    };
  }

  const heroFields = parseFields(
    raw.heroFields ?? [],
    service,
    "hero",
    `services.${service}.heroFields`,
  );
  if (!heroFields.ok) {
    return heroFields;
  }

  const resultsFilters = parseFields(
    raw.resultsFilters ?? [],
    service,
    "results",
    `services.${service}.resultsFilters`,
  );
  if (!resultsFilters.ok) {
    return resultsFilters;
  }

  return {
    ok: true,
    data: {
      heroFields: heroFields.data,
      resultsFilters: resultsFilters.data,
    },
  };
}

/**
 * Validate and normalize a search-filter config (mirrors DB RPC rules).
 * Icons are normalized to the allowlist (unknown → `search`).
 */
export function validateSearchFilterConfig(
  raw: unknown,
): ValidationResult<SearchFilterConfig> {
  if (!isPlainObject(raw)) {
    return { ok: false, error: "Search filter config must be an object." };
  }

  if (raw.version !== SEARCH_FILTER_CONFIG_VERSION) {
    return {
      ok: false,
      error: "Unsupported search filter config version.",
    };
  }

  if (!isPlainObject(raw.hero)) {
    return { ok: false, error: "hero is required." };
  }
  if (!isPlainObject(raw.services)) {
    return { ok: false, error: "services is required." };
  }

  const services = {} as Record<
    SearchFilterServiceKey,
    SearchFilterServiceConfig
  >;

  for (const service of SEARCH_FILTER_SERVICE_KEYS) {
    if (!(service in raw.services)) {
      return {
        ok: false,
        error: `Missing services.${service} configuration.`,
      };
    }
    const parsed = parseServiceConfig(raw.services[service], service);
    if (!parsed.ok) {
      return parsed;
    }
    services[service] = parsed.data;
  }

  for (const key of Object.keys(raw.services)) {
    if (!isSearchFilterServiceKey(key)) {
      return { ok: false, error: `Unknown service key ${key}.` };
    }
  }

  const tabsRaw = raw.hero.tabs;
  if (!Array.isArray(tabsRaw)) {
    return { ok: false, error: "hero.tabs must be an array." };
  }

  const seenTabs = new Set<string>();
  const enabledIds: SearchFilterServiceKey[] = [];
  const tabs: SearchFilterHeroTabConfig[] = [];

  for (const tabRaw of tabsRaw) {
    if (!isPlainObject(tabRaw)) {
      return { ok: false, error: "hero.tabs entries must be objects." };
    }

    const id =
      typeof tabRaw.id === "string" ? tabRaw.id.trim() : "";
    if (!isSearchFilterServiceKey(id)) {
      return { ok: false, error: "Invalid hero tab id." };
    }
    if (seenTabs.has(id)) {
      return { ok: false, error: `Duplicate hero tab id ${id}.` };
    }
    seenTabs.add(id);

    if (typeof tabRaw.enabled !== "boolean") {
      return {
        ok: false,
        error: `hero.tabs.${id}.enabled must be a boolean.`,
      };
    }

    if (
      typeof tabRaw.sortOrder !== "number" ||
      !Number.isInteger(tabRaw.sortOrder) ||
      tabRaw.sortOrder < 0 ||
      tabRaw.sortOrder > SEARCH_FILTER_SORT_ORDER_MAX
    ) {
      return {
        ok: false,
        error: `hero.tabs.${id}.sortOrder out of range.`,
      };
    }

    const label = parseLabelMap(tabRaw.label, `hero.tabs.${id}`);
    if (!label.ok) {
      return label;
    }

    const icon = normalizeSearchFilterIcon(tabRaw.icon);
    if (tabRaw.enabled) {
      enabledIds.push(id);
    }

    tabs.push({
      id,
      enabled: tabRaw.enabled,
      label: label.data,
      icon,
      sortOrder: tabRaw.sortOrder,
    });
  }

  for (const service of SEARCH_FILTER_SERVICE_KEYS) {
    if (!seenTabs.has(service)) {
      return {
        ok: false,
        error: `hero.tabs must include allowlisted service ${service}.`,
      };
    }
  }

  if (enabledIds.length < 1) {
    return {
      ok: false,
      error: "At least one hero tab must be enabled.",
    };
  }

  const defaultTabRaw =
    typeof raw.hero.defaultTab === "string"
      ? raw.hero.defaultTab.trim()
      : "";
  if (
    !isSearchFilterServiceKey(defaultTabRaw) ||
    !enabledIds.includes(defaultTabRaw)
  ) {
    return {
      ok: false,
      error: "hero.defaultTab must be an enabled tab.",
    };
  }

  if (typeof raw.hero.showAiTripPlanner !== "boolean") {
    return {
      ok: false,
      error: "hero.showAiTripPlanner must be a boolean.",
    };
  }

  return {
    ok: true,
    data: {
      version: SEARCH_FILTER_CONFIG_VERSION,
      hero: {
        defaultTab: defaultTabRaw,
        showAiTripPlanner: raw.hero.showAiTripPlanner,
        tabs,
      },
      services,
    },
  };
}
