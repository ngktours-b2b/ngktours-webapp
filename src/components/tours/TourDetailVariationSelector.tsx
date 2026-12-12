"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { MaterialIcon } from "@/components/ui/MaterialIcon";
import {
  resolveSelectedStorefrontVariation,
  type StorefrontTourVariation,
  type StorefrontVariantLink,
} from "@/lib/tours/storefront-cms-tours";
import { getTourDetailLabels } from "@/lib/tours/tour-detail-labels";

type Props = {
  variations?: StorefrontTourVariation[];
  variantLinks?: StorefrontVariantLink[];
  currentTourSlug?: string;
  initialSlug?: string | null;
  locale?: string;
};

export function TourDetailVariationSelector({
  variations = [],
  variantLinks = [],
  currentTourSlug,
  initialSlug,
  locale = "en",
}: Props) {
  const labels = getTourDetailLabels(locale);
  const initial = resolveSelectedStorefrontVariation(variations, initialSlug);
  const [selectedSlug, setSelectedSlug] = useState(initial?.slug ?? "");

  // Independent Tour Variant Group pills (preferred): each pill navigates to its real /tours/[slug] URL
  if (variantLinks.length >= 2) {
    return (
      <section className="td-card" aria-label={labels.tourOptions}>
        <h3>{labels.tourOptions}</h3>
        <nav
          className="mt-3 flex flex-wrap gap-2"
          aria-label={labels.tourVariantsAria}
        >
          {variantLinks.map((variant) => {
            const isSelected =
              Boolean(currentTourSlug) &&
              variant.slug.toLowerCase() === currentTourSlug!.toLowerCase();
            return (
              <Link
                key={variant.tourId}
                href={variant.href}
                aria-current={isSelected ? "page" : undefined}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-sm font-medium transition-colors ${
                  isSelected
                    ? "border-blue-600 bg-blue-50 text-blue-700"
                    : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                }`}
              >
                {isSelected ? (
                  <MaterialIcon name="check_circle" className="!text-[16px]" filled />
                ) : null}
                <span>{variant.label}</span>
              </Link>
            );
          })}
        </nav>
      </section>
    );
  }

  if (variations.length === 0) return null;

  const active =
    resolveSelectedStorefrontVariation(variations, selectedSlug) ?? variations[0];

  const handleSelect = (slug: string) => {
    setSelectedSlug(slug);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.set("variant", slug);
      window.history.replaceState(null, "", url.toString());
    }
  };

  return (
    <section className="td-card" aria-label={labels.tourOptions}>
      <h3>{labels.tourOptions}</h3>
      <div className="mt-3 flex flex-wrap gap-2" role="tablist" aria-label={labels.tourVariantsAria}>
        {variations.map((variation) => {
          const isSelected = variation.slug === active.slug;
          return (
            <button
              key={variation.id}
              type="button"
              role="tab"
              aria-selected={isSelected}
              onClick={() => handleSelect(variation.slug)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-sm font-medium transition-colors ${
                isSelected
                  ? "border-blue-600 bg-blue-50 text-blue-700"
                  : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              {isSelected ? (
                <MaterialIcon name="check_circle" className="!text-[16px]" filled />
              ) : null}
              <span>{variation.name}</span>
            </button>
          );
        })}
      </div>

      {active.description || active.imageUrl ? (
        <div className="mt-4 flex flex-col gap-3 rounded-lg border border-slate-100 bg-slate-50/70 p-3 sm:flex-row sm:items-start">
          {active.imageUrl ? (
            <div className="relative h-24 w-36 shrink-0 overflow-hidden rounded-md bg-slate-200">
              <Image
                src={active.imageUrl}
                alt={active.name}
                fill
                sizes="144px"
                className="object-cover"
              />
            </div>
          ) : null}
          <div className="min-w-0 flex-1">
            <div className="text-sm font-semibold text-slate-900">{active.name}</div>
            {active.description ? (
              <p className="mt-1 whitespace-pre-line text-sm text-slate-600">
                {active.description}
              </p>
            ) : null}
          </div>
        </div>
      ) : null}
    </section>
  );
}
