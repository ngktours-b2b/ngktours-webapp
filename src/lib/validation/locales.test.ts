import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  isValidBcp47LanguageTag,
  parseCurrencyCode,
  parseExchangeRateString,
  parseLanguageCode,
} from "@/lib/validation/locales";

describe("locale/currency validators", () => {
  it("accepts real BCP-47 tags and rejects arbitrary strings", () => {
    assert.equal(isValidBcp47LanguageTag("en"), true);
    assert.equal(isValidBcp47LanguageTag("ar"), true);
    assert.equal(isValidBcp47LanguageTag("zh-Hans"), true);
    assert.equal(isValidBcp47LanguageTag("EN"), false);
    assert.equal(isValidBcp47LanguageTag("not a tag"), false);
    assert.equal(isValidBcp47LanguageTag("toolongcode"), false);
    assert.equal(parseLanguageCode("es").ok, true);
  });

  it("validates ISO 4217 and decimal rate strings", () => {
    const aed = parseCurrencyCode("aed");
    assert.equal(aed.ok, true);
    assert.equal(aed.ok ? aed.data : null, "AED");
    assert.equal(parseCurrencyCode("US").ok, false);
    assert.equal(parseExchangeRateString("3.6725").ok, true);
    assert.equal(parseExchangeRateString("1e3").ok, false);
    assert.equal(parseExchangeRateString("0").ok, false);
  });
});
