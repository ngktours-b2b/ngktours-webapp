import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import {
  buildLocaleSwitchHref,
  buildLocaleSwitchPathname,
  buildLocalizedPathname,
  resolveStorefrontLocale,
} from "@/lib/i18n/locale-path";
import { resolveLocaleRewrite } from "@/lib/i18n/locale-rewrite";
import { directionForLocale } from "@/lib/i18n/locale-headers";
import { FALLBACK_LANGUAGES } from "@/lib/i18n/load-storefront-locales";

describe("resolveStorefrontLocale", () => {
  const enabled = ["en", "ar", "es"] as const;

  it("uses default English on unprefixed paths (ignores would-be cookie)", () => {
    const resolved = resolveStorefrontLocale({
      pathname: "/tours/dubai-city",
      enabledLocales: enabled,
      defaultLocale: "en",
    });
    assert.equal(resolved.locale, "en");
    assert.equal(resolved.fromPrefix, false);
    assert.equal(resolved.pathnameWithoutLocale, "/tours/dubai-city");
  });

  it("lets explicit enabled prefix win", () => {
    const resolved = resolveStorefrontLocale({
      pathname: "/ar/tours/dubai-city",
      enabledLocales: enabled,
      defaultLocale: "en",
    });
    assert.equal(resolved.locale, "ar");
    assert.equal(resolved.fromPrefix, true);
    assert.equal(resolved.pathnameWithoutLocale, "/tours/dubai-city");
  });

  it("does not treat disabled locale prefixes as active locale", () => {
    const resolved = resolveStorefrontLocale({
      pathname: "/fr/tours",
      enabledLocales: ["en", "ar"],
      defaultLocale: "en",
    });
    assert.equal(resolved.locale, "en");
    assert.equal(resolved.fromPrefix, false);
    assert.equal(resolved.pathnameWithoutLocale, "/fr/tours");
  });

  it("builds unprefixed paths for default locale", () => {
    assert.equal(
      buildLocalizedPathname({
        pathnameWithoutLocale: "/tours",
        locale: "en",
        defaultLocale: "en",
      }),
      "/tours",
    );
    assert.equal(
      buildLocalizedPathname({
        pathnameWithoutLocale: "/tours",
        locale: "ar",
        defaultLocale: "en",
      }),
      "/ar/tours",
    );
  });

  it("switches English ↔ Arabic and English ↔ Spanish without losing the page path", () => {
    assert.equal(
      buildLocaleSwitchPathname({
        currentPathname: "/tours/dubai-city",
        nextLocale: "ar",
        defaultLocale: "en",
        enabledLocales: enabled,
      }),
      "/ar/tours/dubai-city",
    );
    assert.equal(
      buildLocaleSwitchPathname({
        currentPathname: "/ar/tours/dubai-city",
        nextLocale: "en",
        defaultLocale: "en",
        enabledLocales: enabled,
      }),
      "/tours/dubai-city",
    );
    assert.equal(
      buildLocaleSwitchPathname({
        currentPathname: "/",
        nextLocale: "es",
        defaultLocale: "en",
        enabledLocales: enabled,
      }),
      "/es",
    );
    assert.equal(
      buildLocaleSwitchPathname({
        currentPathname: "/es/NGK-hotels",
        nextLocale: "en",
        defaultLocale: "en",
        enabledLocales: enabled,
      }),
      "/NGK-hotels",
    );
    assert.equal(
      buildLocaleSwitchPathname({
        currentPathname: "/ar",
        nextLocale: "es",
        defaultLocale: "en",
        enabledLocales: enabled,
      }),
      "/es",
    );
  });

  it("buildLocaleSwitchHref preserves query and hash without duplicating prefixes", () => {
    assert.equal(
      buildLocaleSwitchHref({
        currentPathname: "/tours/search",
        nextLocale: "es",
        defaultLocale: "en",
        enabledLocales: enabled,
        search: "?destination=egypt&page=2",
        hash: "#results",
      }),
      "/es/tours/search?destination=egypt&page=2#results",
    );
    assert.equal(
      buildLocaleSwitchHref({
        currentPathname: "/es/tours/search",
        nextLocale: "en",
        defaultLocale: "en",
        enabledLocales: enabled,
        search: "?destination=egypt&page=2",
      }),
      "/tours/search?destination=egypt&page=2",
    );
  });
});

describe("resolveLocaleRewrite", () => {
  it("rewrites non-default locale prefixes and leaves English unprefixed", () => {
    assert.deepEqual(resolveLocaleRewrite("/ar/tours"), {
      locale: "ar",
      pathnameWithoutLocale: "/tours",
      rewritePathname: "/tours",
    });
    assert.deepEqual(resolveLocaleRewrite("/es"), {
      locale: "es",
      pathnameWithoutLocale: "/",
      rewritePathname: "/",
    });
    assert.deepEqual(resolveLocaleRewrite("/tours"), {
      locale: "en",
      pathnameWithoutLocale: "/tours",
      rewritePathname: null,
    });
  });

  it("does not rewrite reserved first segments as locales", () => {
    assert.deepEqual(resolveLocaleRewrite("/login"), {
      locale: "en",
      pathnameWithoutLocale: "/login",
      rewritePathname: null,
    });
    assert.deepEqual(resolveLocaleRewrite("/cmsadmin/dashboard"), {
      locale: "en",
      pathnameWithoutLocale: "/cmsadmin/dashboard",
      rewritePathname: null,
    });
  });
});

describe("directionForLocale", () => {
  it("maps Arabic to RTL and other storefront locales to LTR", () => {
    assert.equal(directionForLocale("ar"), "rtl");
    assert.equal(directionForLocale("en"), "ltr");
    assert.equal(directionForLocale("es"), "ltr");
  });
});

describe("initial languages configuration (en, es, ar)", () => {
  it("exposes exactly en (default, LTR), es (LTR), and ar (RTL) in FALLBACK_LANGUAGES", () => {
    assert.deepEqual(
      FALLBACK_LANGUAGES.map((l) => ({
        code: l.code,
        direction: l.direction,
        isDefault: l.isDefault,
      })),
      [
        { code: "en", direction: "ltr", isDefault: true },
        { code: "es", direction: "ltr", isDefault: false },
        { code: "ar", direction: "rtl", isDefault: false },
      ],
    );
    assert.equal(
      FALLBACK_LANGUAGES.some((l) => l.code === "zh_hans"),
      false,
    );
  });

  it("enables en, es, ar in database-ngk.sql without zh_hans", () => {
    const root = process.cwd();
    const fullSchema = readFileSync(path.join(root, "database-ngk.sql"), "utf8");

    for (const sql of [fullSchema]) {
      assert.match(sql, /\('en',\s*'English',\s*'English',\s*'ltr',\s*true,\s*true,\s*10\)/);
      assert.match(sql, /\('es',\s*'Spanish',\s*'Español',\s*'ltr',\s*true,\s*false,\s*20\)/);
      assert.match(sql, /\('ar',\s*'Arabic',\s*'العربية',\s*'rtl',\s*true,\s*false,\s*30\)/);
      assert.doesNotMatch(sql, /\('zh_hans'/);
    }
  });
});
