import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { getDefaultSearchFilterConfig } from "@/lib/cms/search-filters/default-config";
import {
  canToggleSearchFilterFieldVisibility,
  getSearchFilterFieldMeta,
  shouldRenderSearchFilterField,
} from "@/lib/cms/search-filters/registry";
import { normalizeSearchFilterIcon } from "@/lib/cms/search-filters/icons";
import { validateSearchFilterConfig } from "@/lib/cms/search-filters/validate-search-filter-config";
import type { SearchFilterConfig } from "@/types/search-filters";

function cloneDefault(): SearchFilterConfig {
  return structuredClone(getDefaultSearchFilterConfig());
}

describe("search filter field visibility capabilities", () => {
  it("marks guests always_visible and non-toggleable", () => {
    const guests = getSearchFilterFieldMeta("tours", "hero", "guests");
    assert.ok(guests);
    assert.equal(guests.visibility, "always_visible");
    assert.equal(guests.panelRequired, true);
    assert.equal(canToggleSearchFilterFieldVisibility(guests.visibility), false);
    assert.equal(shouldRenderSearchFilterField(guests.visibility, false), true);
  });

  it("marks destination optional and options-editable", () => {
    const destination = getSearchFilterFieldMeta("tours", "hero", "destination");
    assert.ok(destination);
    assert.equal(destination.visibility, "optional");
    assert.equal(destination.optionsEditable, true);
    assert.equal(
      canToggleSearchFilterFieldVisibility(destination.visibility),
      true,
    );
    assert.equal(
      shouldRenderSearchFilterField(destination.visibility, false),
      false,
    );
  });

  it("rejects unknown field keys for empty services", () => {
    assert.equal(getSearchFilterFieldMeta("flights", "hero", "guests"), null);
  });
});

describe("normalizeSearchFilterIcon", () => {
  it("keeps allowlisted icons and falls back otherwise", () => {
    assert.equal(normalizeSearchFilterIcon("explore"), "explore");
    assert.equal(normalizeSearchFilterIcon(" Flight_Takeoff "), "flight_takeoff");
    assert.equal(normalizeSearchFilterIcon("not-a-real-icon"), "search");
    assert.equal(normalizeSearchFilterIcon(""), "search");
  });
});

describe("validateSearchFilterConfig", () => {
  it("accepts the default seed config", () => {
    const config = getDefaultSearchFilterConfig();
    assert.equal(config.version, 1);
    assert.equal(config.hero.defaultTab, "tours");
    assert.equal(config.services.tours.heroFields.length, 5);
  });

  it("rejects disabling always_visible guests", () => {
    const config = cloneDefault();
    const guests = config.services.tours.heroFields.find(
      (field) => field.key === "guests",
    );
    assert.ok(guests);
    guests.enabled = false;
    const result = validateSearchFilterConfig(config);
    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.match(result.error, /always_visible/);
    }
  });

  it("rejects options on non-editable fields", () => {
    const config = cloneDefault();
    const guests = config.services.tours.heroFields.find(
      (field) => field.key === "guests",
    );
    assert.ok(guests);
    guests.options = [{ value: "x", label: { en: "X" } }];
    const result = validateSearchFilterConfig(config);
    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.match(result.error, /options are not editable/);
    }
  });

  it("rejects duplicate option values", () => {
    const config = cloneDefault();
    const destination = config.services.tours.heroFields.find(
      (field) => field.key === "destination",
    );
    assert.ok(destination);
    destination.options = [
      { value: "Dubai", label: { en: "Dubai" } },
      { value: "Dubai", label: { en: "Dubai again" } },
    ];
    const result = validateSearchFilterConfig(config);
    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.match(result.error, /duplicate option value/);
    }
  });

  it("rejects option labels without en", () => {
    const config = cloneDefault();
    const destination = config.services.tours.heroFields.find(
      (field) => field.key === "destination",
    );
    assert.ok(destination);
    destination.options = [{ value: "X", label: { ar: "س" } }];
    const result = validateSearchFilterConfig(config);
    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.match(result.error, /label\.en/);
    }
  });

  it("rejects oversized option lists", () => {
    const config = cloneDefault();
    const destination = config.services.tours.heroFields.find(
      (field) => field.key === "destination",
    );
    assert.ok(destination);
    destination.options = Array.from({ length: 51 }, (_, index) => ({
      value: `v${index}`,
      label: { en: `Label ${index}` },
    }));
    const result = validateSearchFilterConfig(config);
    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.match(result.error, /too many options/);
    }
  });

  it("rejects operator-controlled required flags", () => {
    const config = cloneDefault();
    const guests = config.services.tours.heroFields.find(
      (field) => field.key === "guests",
    );
    assert.ok(guests);
    const poisoned = {
      ...config,
      services: {
        ...config.services,
        tours: {
          ...config.services.tours,
          heroFields: config.services.tours.heroFields.map((field) =>
            field.key === "guests" ? { ...field, required: true } : field,
          ),
        },
      },
    };
    const result = validateSearchFilterConfig(poisoned);
    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.match(result.error, /operator-controlled required/);
    }
  });

  it("rejects defaultTab that is disabled", () => {
    const config = cloneDefault();
    const toursTab = config.hero.tabs.find((tab) => tab.id === "tours");
    assert.ok(toursTab);
    toursTab.enabled = false;
    config.hero.defaultTab = "tours";
    const result = validateSearchFilterConfig(config);
    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.match(result.error, /defaultTab/);
    }
  });

  it("normalizes unknown tab icons to search", () => {
    const config = cloneDefault();
    const toursTab = config.hero.tabs.find((tab) => tab.id === "tours");
    assert.ok(toursTab);
    toursTab.icon = "totally_fake_icon";
    const result = validateSearchFilterConfig(config);
    assert.equal(result.ok, true);
    if (result.ok) {
      const normalized = result.data.hero.tabs.find((tab) => tab.id === "tours");
      assert.equal(normalized?.icon, "search");
    }
  });

  it("rejects freeform / unknown field keys", () => {
    const config = cloneDefault();
    config.services.tours.heroFields.push({
      key: "customMagicField",
      enabled: true,
      sortOrder: 99,
      label: { en: "Nope" },
    });
    const result = validateSearchFilterConfig(config);
    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.match(result.error, /unknown field key/);
    }
  });
});
