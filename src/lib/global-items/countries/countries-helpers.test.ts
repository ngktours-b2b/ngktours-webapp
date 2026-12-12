import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  filterGlobalCountries,
  getCountryByCode,
  getCountryFlagSrc,
  getCountryNameByCode,
  normalizeCountryValueForSave,
  parseCountryAlpha2,
  parseCountryName,
  parseCountrySortOrder,
  parseOptionalCountryAlpha3,
  parseOptionalFlagAsset,
  parseReorderCountryIds,
  resolveCountryCode,
  resolveCountryDisplayLabel,
} from "@/lib/global-items/countries";
import type { PublicGlobalCountry } from "@/types/global-items";

const SAMPLE_COUNTRIES: PublicGlobalCountry[] = [
  {
    id: "00000000-0000-4000-8000-000000000001",
    codeAlpha2: "AE",
    codeAlpha3: "ARE",
    name: "United Arab Emirates",
    flagAsset: "ae",
    sortOrder: 10,
  },
  {
    id: "00000000-0000-4000-8000-000000000002",
    codeAlpha2: "PK",
    codeAlpha3: "PAK",
    name: "Pakistan",
    flagAsset: "pk",
    sortOrder: 20,
  },
  {
    id: "00000000-0000-4000-8000-000000000003",
    codeAlpha2: "IN",
    codeAlpha3: "IND",
    name: "India",
    flagAsset: "in",
    sortOrder: 30,
  },
  {
    id: "00000000-0000-4000-8000-000000000004",
    codeAlpha2: "GB",
    codeAlpha3: "GBR",
    name: "United Kingdom",
    flagAsset: "gb",
    sortOrder: 40,
  },
];

describe("global countries validation helpers", () => {
  it("validates ISO alpha-2 and alpha-3 country codes", () => {
    assert.deepEqual(parseCountryAlpha2("ae"), { ok: true, value: "AE" });
    assert.equal(parseCountryAlpha2("ARE").ok, false);
    assert.equal(parseCountryAlpha2("1A").ok, false);

    assert.deepEqual(parseOptionalCountryAlpha3(""), { ok: true, value: null });
    assert.deepEqual(parseOptionalCountryAlpha3("are"), { ok: true, value: "ARE" });
    assert.equal(parseOptionalCountryAlpha3("AE").ok, false);
  });

  it("validates country names, flag assets, sort orders, and reorder payloads", () => {
    assert.deepEqual(parseCountryName("  United   Arab Emirates "), {
      ok: true,
      value: "United Arab Emirates",
    });
    assert.equal(parseCountryName("   ").ok, false);

    assert.deepEqual(parseOptionalFlagAsset("", "AE"), { ok: true, value: "ae" });
    assert.equal(parseOptionalFlagAsset("../etc/passwd").ok, false);
    assert.equal(parseOptionalFlagAsset("/abs/path").ok, false);

    assert.deepEqual(parseCountrySortOrder("50"), { ok: true, value: 50 });
    assert.equal(parseCountrySortOrder("-1").ok, false);
    assert.equal(parseCountrySortOrder("100001").ok, false);

    assert.equal(
      parseReorderCountryIds([
        "00000000-0000-4000-8000-000000000001",
        "00000000-0000-4000-8000-000000000002",
      ]).ok,
      true,
    );
    assert.equal(
      parseReorderCountryIds([
        "00000000-0000-4000-8000-000000000001",
        "00000000-0000-4000-8000-000000000001",
      ]).ok,
      false,
    );
    assert.equal(parseReorderCountryIds([]).ok, false);
  });
});

describe("global countries lookup & legacy compatibility helpers", () => {
  it("resolves same-origin 4:3 SVG flag paths and rejects unsafe keys", () => {
    assert.equal(getCountryFlagSrc(SAMPLE_COUNTRIES[0]), "/flags/4x3/ae.svg");
    assert.equal(getCountryFlagSrc("GB"), "/flags/4x3/gb.svg");
    assert.equal(getCountryFlagSrc("../bad"), null);
    assert.equal(getCountryFlagSrc(null), null);
  });

  it("resolves ISO alpha-2, alpha-3, and legacy full country names without guessing unknown values", () => {
    assert.equal(resolveCountryCode("AE", SAMPLE_COUNTRIES), "AE");
    assert.equal(resolveCountryCode("pk", SAMPLE_COUNTRIES), "PK");
    assert.equal(resolveCountryCode("IND", SAMPLE_COUNTRIES), "IN");
    assert.equal(resolveCountryCode("United Arab Emirates", SAMPLE_COUNTRIES), "AE");
    assert.equal(resolveCountryCode("  united kingdom ", SAMPLE_COUNTRIES), "GB");
    assert.equal(resolveCountryCode("Atlantis", SAMPLE_COUNTRIES), null);
    assert.equal(resolveCountryCode("Other", SAMPLE_COUNTRIES), null);
  });

  it("preserves unknown legacy display labels safely", () => {
    assert.equal(resolveCountryDisplayLabel("AE", SAMPLE_COUNTRIES), "United Arab Emirates");
    assert.equal(resolveCountryDisplayLabel("Pakistan", SAMPLE_COUNTRIES), "Pakistan");
    assert.equal(resolveCountryDisplayLabel("Other", SAMPLE_COUNTRIES), "Other");
    assert.equal(getCountryNameByCode(SAMPLE_COUNTRIES, "GB"), "United Kingdom");
    assert.equal(getCountryByCode(SAMPLE_COUNTRIES, "ZZ"), null);
  });

  it("normalizes known legacy names/codes to ISO alpha-2 on save while preserving unknown values", () => {
    assert.equal(normalizeCountryValueForSave("United Arab Emirates", SAMPLE_COUNTRIES), "AE");
    assert.equal(normalizeCountryValueForSave("pk", SAMPLE_COUNTRIES), "PK");
    assert.equal(normalizeCountryValueForSave("IND", SAMPLE_COUNTRIES), "IN");
    assert.equal(normalizeCountryValueForSave("  Other  ", SAMPLE_COUNTRIES), "Other");
    assert.equal(normalizeCountryValueForSave("Atlantis", SAMPLE_COUNTRIES), "Atlantis");
    assert.equal(normalizeCountryValueForSave("   ", SAMPLE_COUNTRIES), "");
  });

  it("filters countries by name, alpha-2, and alpha-3", () => {
    assert.equal(filterGlobalCountries(SAMPLE_COUNTRIES, "emirates").length, 1);
    assert.equal(filterGlobalCountries(SAMPLE_COUNTRIES, "pak").length, 1);
    assert.equal(filterGlobalCountries(SAMPLE_COUNTRIES, "gb").length, 1);
    assert.equal(filterGlobalCountries(SAMPLE_COUNTRIES, "").length, 4);
  });
});
