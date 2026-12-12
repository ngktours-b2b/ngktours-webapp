import {
  getSearchFilterFieldMeta,
  shouldRenderSearchFilterField,
} from "@/lib/cms/search-filters/registry";
import type {
  SearchFilterConfig,
  SearchFilterFieldConfig,
  SearchFilterHeroTabConfig,
  SearchFilterServiceKey,
} from "@/types/search-filters";

export type StorefrontSearchTab = {
  id: SearchFilterServiceKey;
  label: string;
  icon: string;
  sortOrder: number;
};

export function getStorefrontSearchTabs(
  config: SearchFilterConfig,
): StorefrontSearchTab[] {
  return config.hero.tabs
    .filter((tab) => tab.enabled)
    .slice()
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((tab) => ({
      id: tab.id,
      label: tab.label.en || tab.id,
      icon: tab.icon,
      sortOrder: tab.sortOrder,
    }));
}

export function resolveStorefrontDefaultTab(
  config: SearchFilterConfig,
): SearchFilterServiceKey {
  const tabs = getStorefrontSearchTabs(config);
  if (tabs.some((tab) => tab.id === config.hero.defaultTab)) {
    return config.hero.defaultTab;
  }
  return tabs[0]?.id ?? "tours";
}

export function getVisibleServiceFields(
  config: SearchFilterConfig,
  service: SearchFilterServiceKey,
  area: "hero" | "results",
): SearchFilterFieldConfig[] {
  const list =
    area === "hero"
      ? config.services[service].heroFields
      : config.services[service].resultsFilters;

  return list
    .filter((field) => {
      const meta = getSearchFilterFieldMeta(service, area, field.key);
      if (!meta) return false;
      return shouldRenderSearchFilterField(meta.visibility, field.enabled);
    })
    .slice()
    .sort((a, b) => a.sortOrder - b.sortOrder);
}

export function findServiceField(
  fields: readonly SearchFilterFieldConfig[],
  key: string,
): SearchFilterFieldConfig | undefined {
  return fields.find((field) => field.key === key);
}

export function optionLabels(
  field: SearchFilterFieldConfig | undefined,
): Array<{ value: string; label: string }> {
  if (!field?.options?.length) return [];
  return field.options.map((option) => ({
    value: option.value,
    label: option.label.en || option.value,
  }));
}

export function isResultsFilterVisible(
  config: SearchFilterConfig,
  service: SearchFilterServiceKey,
  key: string,
): boolean {
  const fields = getVisibleServiceFields(config, service, "results");
  return fields.some((field) => field.key === key);
}

export function getHeroTabConfig(
  config: SearchFilterConfig,
  id: SearchFilterServiceKey,
): SearchFilterHeroTabConfig | undefined {
  return config.hero.tabs.find((tab) => tab.id === id);
}
