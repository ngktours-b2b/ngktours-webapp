import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { canViewStorefrontPrices } from "@/lib/auth/storefront-prices";
import { buildLocaleSwitchPathname } from "@/lib/i18n/locale-path";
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

  it("supports LTR ↔ RTL document direction mapping used during soft language switches", () => {
    assert.equal(directionForLocale("en"), "ltr");
    assert.equal(directionForLocale("es"), "ltr");
    assert.equal(directionForLocale("ar"), "rtl");
  });
});
