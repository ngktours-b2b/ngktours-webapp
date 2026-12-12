import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { getDefaultSearchFilterConfig } from "@/lib/cms/search-filters/default-config";
import {
  getStorefrontSearchTabs,
  getVisibleServiceFields,
  isResultsFilterVisible,
  resolveStorefrontDefaultTab,
} from "@/lib/cms/search-filters/storefront";

describe("storefront search filter helpers", () => {
  it("returns only enabled hero tabs sorted by sortOrder", () => {
    const config = getDefaultSearchFilterConfig();
    const tours = config.hero.tabs.find((tab) => tab.id === "tours");
    assert.ok(tours);
    tours.enabled = false;
    config.hero.defaultTab = "packages";

    const tabs = getStorefrontSearchTabs(config);
    assert.equal(tabs.some((tab) => tab.id === "tours"), false);
    assert.equal(resolveStorefrontDefaultTab(config), "packages");
  });

  it("keeps always_visible guests even if somehow disabled in raw data", () => {
    const config = getDefaultSearchFilterConfig();
    const guests = config.services.tours.heroFields.find(
      (field) => field.key === "guests",
    );
    assert.ok(guests);
    guests.enabled = false;
    // Validator would reject this for CMS saves; storefront still respects capability.
    const visible = getVisibleServiceFields(config, "tours", "hero");
    assert.equal(visible.some((field) => field.key === "guests"), true);
  });

  it("hides optional results filters when disabled", () => {
    const config = getDefaultSearchFilterConfig();
    const price = config.services.tours.resultsFilters.find(
      (field) => field.key === "price",
    );
    assert.ok(price);
    price.enabled = false;
    assert.equal(isResultsFilterVisible(config, "tours", "price"), false);
    assert.equal(isResultsFilterVisible(config, "tours", "nameSearch"), true);
  });
});
