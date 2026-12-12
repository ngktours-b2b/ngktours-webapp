import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { getTourDetailLabels } from "@/lib/tours/tour-detail-labels";

const ROOT = process.cwd();

test("getTourDetailLabels returns en (default), es, ar, and falls back to en", () => {
  const en = getTourDetailLabels("en");
  assert.equal(en.aboutThisTour, "About this tour");
  assert.equal(en.tourOptions, "Tour Options");
  assert.equal(en.whatsIncluded, "What’s Included");
  assert.equal(en.tourItinerary, "Tour Itinerary");
  assert.equal(en.cancellationPolicy, "Cancellation policy");

  const es = getTourDetailLabels("es");
  assert.equal(es.aboutThisTour, "Acerca de este tour");
  assert.equal(es.tourOptions, "Opciones del tour");
  assert.equal(es.whatsIncluded, "Qué incluye");
  assert.equal(es.tourItinerary, "Itinerario del tour");
  assert.equal(es.cancellationPolicy, "Política de cancelación");

  const ar = getTourDetailLabels("ar");
  assert.equal(ar.aboutThisTour, "عن هذه الجولة");
  assert.equal(ar.tourOptions, "خيارات الجولة");
  assert.equal(ar.whatsIncluded, "ما يشمله العرض");
  assert.equal(ar.tourItinerary, "برنامج الجولة");
  assert.equal(ar.cancellationPolicy, "سياسة الإلغاء");

  const fallback = getTourDetailLabels("fr");
  assert.deepEqual(fallback, en);
  assert.deepEqual(getTourDetailLabels(null), en);
});

test("TourDetailContent removes placeholder map banner and uses RTL-safe alignment", () => {
  const src = fs.readFileSync(
    path.join(ROOT, "src/components/tours/TourDetailContent.tsx"),
    "utf8",
  );
  assert.ok(!src.includes("Map preview unavailable in frontend mock"));
  assert.ok(!src.includes('id="itinerary-map"'));
  assert.ok(src.includes("getTourDetailLabels"));
  assert.ok(src.includes("text-start"));
  assert.ok(src.includes("ms-2"));
});

test("TourResultCard and TourCard use buildLocalizedPathname for locale-aware navigation", () => {
  const resultCardSrc = fs.readFileSync(
    path.join(ROOT, "src/components/tours/TourResultCard.tsx"),
    "utf8",
  );
  assert.ok(resultCardSrc.includes("buildLocalizedPathname"));

  const tourCardSrc = fs.readFileSync(
    path.join(ROOT, "src/components/tours/TourCard.tsx"),
    "utf8",
  );
  assert.ok(tourCardSrc.includes("buildLocalizedPathname"));
});
