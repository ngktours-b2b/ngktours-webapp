import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { canViewStorefrontPrices } from "@/lib/auth/storefront-prices";
import {
  applyDocumentLocaleAttributes,
  canStartCurrencyChange,
  canStartLocaleChange,
  shouldRefreshAfterLocaleNavigation,
} from "@/lib/auth/storefront-preferences-logic";
import {
  buildLocaleSwitchHref,
  buildLocaleSwitchPathname,
} from "@/lib/i18n/locale-path";
import { directionForLocale } from "@/lib/i18n/locale-headers";

describe("storefront preference soft-update rules", () => {
  const enabled = ["en", "ar", "es"] as const;

  it("never grants price visibility from anonymous currency preference alone", () => {
    assert.equal(canViewStorefrontPrices(null), false);
    assert.equal(canViewStorefrontPrices(undefined), false);
  });

  it("keeps English unprefixed and applies ar/es prefixes for soft navigation targets", () => {
    assert.equal(
      buildLocaleSwitchPathname({
        currentPathname: "/cart",
        nextLocale: "en",
        defaultLocale: "en",
        enabledLocales: enabled,
      }),
      "/cart",
    );
    assert.equal(
      buildLocaleSwitchPathname({
        currentPathname: "/cart",
        nextLocale: "ar",
        defaultLocale: "en",
        enabledLocales: enabled,
      }),
      "/ar/cart",
    );
    assert.equal(
      buildLocaleSwitchPathname({
        currentPathname: "/ar/cart",
        nextLocale: "es",
        defaultLocale: "en",
        enabledLocales: enabled,
      }),
      "/es/cart",
    );
  });

  it("switches English → Spanish → Arabic → English without duplicating prefixes", () => {
    const enToEs = buildLocaleSwitchPathname({
      currentPathname: "/tours/search",
      nextLocale: "es",
      defaultLocale: "en",
      enabledLocales: enabled,
    });
    assert.equal(enToEs, "/es/tours/search");

    const esToAr = buildLocaleSwitchPathname({
      currentPathname: enToEs,
      nextLocale: "ar",
      defaultLocale: "en",
      enabledLocales: enabled,
    });
    assert.equal(esToAr, "/ar/tours/search");
    assert.doesNotMatch(esToAr, /\/es\/ar\//);
    assert.doesNotMatch(esToAr, /\/ar\/ar\//);

    const arToEn = buildLocaleSwitchPathname({
      currentPathname: esToAr,
      nextLocale: "en",
      defaultLocale: "en",
      enabledLocales: enabled,
    });
    assert.equal(arToEn, "/tours/search");
    assert.doesNotMatch(arToEn, /^\/en\//);
  });

  it("preserves query string and hash across locale switches", () => {
    const search = "?destination=egypt&page=2";
    const hash = "#results";

    assert.equal(
      buildLocaleSwitchHref({
        currentPathname: "/tours/search",
        nextLocale: "es",
        defaultLocale: "en",
        enabledLocales: enabled,
        search,
        hash,
      }),
      "/es/tours/search?destination=egypt&page=2#results",
    );

    assert.equal(
      buildLocaleSwitchHref({
        currentPathname: "/es/tours/search",
        nextLocale: "ar",
        defaultLocale: "en",
        enabledLocales: enabled,
        search,
        hash,
      }),
      "/ar/tours/search?destination=egypt&page=2#results",
    );

    assert.equal(
      buildLocaleSwitchHref({
        currentPathname: "/ar/tours/search",
        nextLocale: "en",
        defaultLocale: "en",
        enabledLocales: enabled,
        search,
        hash,
      }),
      "/tours/search?destination=egypt&page=2#results",
    );
  });

  it("normalizes search/hash that omit leading ?/# and ignores empty markers", () => {
    assert.equal(
      buildLocaleSwitchHref({
        currentPathname: "/tours",
        nextLocale: "es",
        defaultLocale: "en",
        enabledLocales: enabled,
        search: "q=cairo",
        hash: "gallery",
      }),
      "/es/tours?q=cairo#gallery",
    );
    assert.equal(
      buildLocaleSwitchHref({
        currentPathname: "/tours",
        nextLocale: "ar",
        defaultLocale: "en",
        enabledLocales: enabled,
        search: "?",
        hash: "#",
      }),
      "/ar/tours",
    );
  });

  it("supports LTR ↔ RTL document direction mapping used during soft language switches", () => {
    assert.equal(directionForLocale("en"), "ltr");
    assert.equal(directionForLocale("es"), "ltr");
    assert.equal(directionForLocale("ar"), "rtl");
  });

  it("applyDocumentLocaleAttributes sets Arabic lang/dir and restores LTR for English/Spanish", () => {
    const html = { lang: "en", dir: "ltr" };
    const previousDocument = globalThis.document;
    Object.defineProperty(globalThis, "document", {
      configurable: true,
      value: { documentElement: html },
    });

    try {
      applyDocumentLocaleAttributes("ar", "rtl");
      assert.equal(html.lang, "ar");
      assert.equal(html.dir, "rtl");

      applyDocumentLocaleAttributes("es", "ltr");
      assert.equal(html.lang, "es");
      assert.equal(html.dir, "ltr");

      applyDocumentLocaleAttributes("en", "ltr");
      assert.equal(html.lang, "en");
      assert.equal(html.dir, "ltr");
    } finally {
      if (previousDocument === undefined) {
        Reflect.deleteProperty(globalThis, "document");
      } else {
        Object.defineProperty(globalThis, "document", {
          configurable: true,
          value: previousDocument,
        });
      }
    }
  });
});

describe("locale refresh gating after soft navigation", () => {
  it("does not refresh while the locale transition is still pending", () => {
    assert.equal(
      shouldRefreshAfterLocaleNavigation({
        pendingLocaleTarget: "es",
        pathLocale: "es",
        serverLocale: "en",
        isLocaleTransitionPending: true,
      }),
      false,
    );
  });

  it("does not refresh when server locale already matches the landed URL", () => {
    assert.equal(
      shouldRefreshAfterLocaleNavigation({
        pendingLocaleTarget: "es",
        pathLocale: "es",
        serverLocale: "es",
        isLocaleTransitionPending: false,
      }),
      false,
    );
    assert.equal(
      shouldRefreshAfterLocaleNavigation({
        pendingLocaleTarget: "ar",
        pathLocale: "ar",
        serverLocale: "ar",
        isLocaleTransitionPending: false,
      }),
      false,
    );
    assert.equal(
      shouldRefreshAfterLocaleNavigation({
        pendingLocaleTarget: "en",
        pathLocale: "en",
        serverLocale: "en",
        isLocaleTransitionPending: false,
      }),
      false,
    );
  });

  it("refreshes only when the URL landed on the target but server props stayed stale", () => {
    assert.equal(
      shouldRefreshAfterLocaleNavigation({
        pendingLocaleTarget: "es",
        pathLocale: "es",
        serverLocale: "en",
        isLocaleTransitionPending: false,
      }),
      true,
    );
    assert.equal(
      shouldRefreshAfterLocaleNavigation({
        pendingLocaleTarget: "ar",
        pathLocale: "ar",
        serverLocale: "es",
        isLocaleTransitionPending: false,
      }),
      true,
    );
  });

  it("does not refresh when the URL has not reached the pending target yet", () => {
    assert.equal(
      shouldRefreshAfterLocaleNavigation({
        pendingLocaleTarget: "ar",
        pathLocale: "en",
        serverLocale: "en",
        isLocaleTransitionPending: false,
      }),
      false,
    );
  });

  it("does not refresh when there is no pending locale target", () => {
    assert.equal(
      shouldRefreshAfterLocaleNavigation({
        pendingLocaleTarget: null,
        pathLocale: "es",
        serverLocale: "en",
        isLocaleTransitionPending: false,
      }),
      false,
    );
  });
});

describe("independent language and currency pending gates", () => {
  it("allows a locale change while currency is pending, and blocks duplicate locale starts", () => {
    assert.equal(
      canStartLocaleChange({
        isLocalePending: false,
        nextCode: "es",
        currentLocale: "en",
        enabledLanguageCodes: ["en", "es", "ar"],
      }),
      true,
    );
    assert.equal(
      canStartLocaleChange({
        isLocalePending: true,
        nextCode: "es",
        currentLocale: "en",
        enabledLanguageCodes: ["en", "es", "ar"],
      }),
      false,
    );
    assert.equal(
      canStartLocaleChange({
        isLocalePending: false,
        nextCode: "en",
        currentLocale: "en",
        enabledLanguageCodes: ["en", "es", "ar"],
      }),
      false,
    );
  });

  it("allows a currency change while locale is pending, and never grants access without canViewPrices", () => {
    assert.equal(
      canStartCurrencyChange({
        canViewPrices: true,
        isCurrencyPending: false,
        nextCode: "EUR",
        currentCurrencyCode: "USD",
        selectableCurrencyCodes: ["USD", "EUR"],
      }),
      true,
    );
    assert.equal(
      canStartCurrencyChange({
        canViewPrices: true,
        isCurrencyPending: true,
        nextCode: "EUR",
        currentCurrencyCode: "USD",
        selectableCurrencyCodes: ["USD", "EUR"],
      }),
      false,
    );
    assert.equal(
      canStartCurrencyChange({
        canViewPrices: false,
        isCurrencyPending: false,
        nextCode: "EUR",
        currentCurrencyCode: "USD",
        selectableCurrencyCodes: ["USD", "EUR"],
      }),
      false,
    );
  });

  it("treats closely timed language and currency starts as independently gateable", () => {
    assert.equal(
      canStartCurrencyChange({
        canViewPrices: true,
        isCurrencyPending: false,
        nextCode: "AED",
        currentCurrencyCode: "USD",
        selectableCurrencyCodes: ["USD", "AED"],
      }),
      true,
    );
    assert.equal(
      canStartLocaleChange({
        isLocalePending: false,
        nextCode: "ar",
        currentLocale: "en",
        enabledLanguageCodes: ["en", "es", "ar"],
      }),
      true,
    );
  });
});

describe("SiteHeader pending wiring (static)", () => {
  it("disables language and currency controls with independent pending flags", () => {
    const header = readFileSync(
      path.join(process.cwd(), "src/components/layout/SiteHeader.tsx"),
      "utf8",
    );
    assert.match(header, /isLocalePending/);
    assert.match(header, /isCurrencyPending/);
    assert.match(header, /localePending/);
    assert.match(header, /currencyPending/);
    assert.doesNotMatch(header, /disabled=\{preferencePending\}/);
  });
});
