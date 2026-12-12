import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  hasTranslation,
  replaceLocaleTranslations,
  resolveTranslationString,
  setTranslationField,
  translationCompleteness,
} from "@/lib/i18n/translations";
import type { TranslatableFieldRegistry } from "@/types/translations";

const registry: TranslatableFieldRegistry = {
  module: "tours",
  fields: [
    {
      key: "title",
      label: "Title",
      input: "text",
      requiredForCompleteness: true,
    },
    {
      key: "shortDescription",
      label: "Short description",
      input: "textarea",
      requiredForCompleteness: true,
    },
    {
      key: "notes",
      label: "Notes",
      input: "textarea",
      requiredForCompleteness: false,
    },
  ],
};

describe("translation helpers", () => {
  const english = {
    title: "Dubai City Tour",
    shortDescription: "See the city",
    notes: "EN notes",
  };

  it("falls back to English when translation missing", () => {
    assert.equal(
      resolveTranslationString({
        english,
        translations: {},
        locale: "ar",
        field: "title",
      }),
      "Dubai City Tour",
    );
  });

  it("returns localized value when present", () => {
    assert.equal(
      resolveTranslationString({
        english,
        translations: { ar: { title: "جولة دبي" } },
        locale: "ar",
        field: "title",
      }),
      "جولة دبي",
    );
    assert.equal(hasTranslation({ ar: { title: "جولة دبي" } }, "ar", "title"), true);
  });

  it("merge-safe field updates do not clobber sibling locales", () => {
    const base = { ar: { title: "AR" }, es: { title: "ES" } };
    const next = setTranslationField(base, "ar", "shortDescription", "AR short");
    assert.equal(next.es.title, "ES");
    assert.equal(next.ar.title, "AR");
    assert.equal(next.ar.shortDescription, "AR short");
  });

  it("replaceLocaleTranslations only replaces one locale", () => {
    const next = replaceLocaleTranslations(
      { ar: { title: "old" }, es: { title: "ES" } },
      "ar",
      { title: "new", shortDescription: "s" },
    );
    assert.deepEqual(next.ar, { title: "new", shortDescription: "s" });
    assert.equal(next.es.title, "ES");
  });

  it("computes completeness against required registry fields", () => {
    const partial = translationCompleteness({
      registry,
      english,
      translations: { ar: { title: "AR only" } },
      locale: "ar",
    });
    assert.equal(partial.required, 2);
    assert.equal(partial.filled, 1);
    assert.equal(partial.isComplete, false);
    assert.deepEqual(partial.missingKeys, ["shortDescription"]);

    const complete = translationCompleteness({
      registry,
      english,
      translations: {
        ar: { title: "AR", shortDescription: "AR short" },
      },
      locale: "ar",
    });
    assert.equal(complete.isComplete, true);
  });
});
