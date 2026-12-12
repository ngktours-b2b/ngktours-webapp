import assert from "node:assert/strict";
import { describe, it, before, after } from "node:test";
import { buildLocaleAlternates } from "@/lib/i18n/seo-alternates";

describe("buildLocaleAlternates", () => {
  const previous = process.env.NEXT_PUBLIC_SITE_URL;

  before(() => {
    process.env.NEXT_PUBLIC_SITE_URL = "https://www.ngktours.com";
  });

  after(() => {
    if (previous === undefined) {
      delete process.env.NEXT_PUBLIC_SITE_URL;
    } else {
      process.env.NEXT_PUBLIC_SITE_URL = previous;
    }
  });

  it("emits English canonical and only ready locale alternates", () => {
    const result = buildLocaleAlternates({
      pathnameWithoutLocale: "/tours/dubai-city",
      defaultLocale: "en",
      translationReadyLocales: ["en", "ar"],
    });
    assert.equal(
      result.canonical,
      "https://www.ngktours.com/tours/dubai-city",
    );
    assert.equal(
      result.languages.en,
      "https://www.ngktours.com/tours/dubai-city",
    );
    assert.equal(
      result.languages.ar,
      "https://www.ngktours.com/ar/tours/dubai-city",
    );
    assert.equal(result.languages.es, undefined);
  });

  it("does not invent incomplete locales when only English is ready", () => {
    const result = buildLocaleAlternates({
      pathnameWithoutLocale: "/destinations/uae",
      translationReadyLocales: ["en"],
    });
    assert.deepEqual(Object.keys(result.languages).sort(), ["en"]);
  });
});
