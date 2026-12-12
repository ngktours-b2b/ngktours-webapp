"use client";

import Link from "next/link";
import { asRecord, readString } from "@/lib/cms/pages/settings-helpers";
import type { CmsPageSectionSettings, PageRenderContext } from "@/types/cms-pages";

type Props = {
  settings: CmsPageSectionSettings;
  context: PageRenderContext;
};

export function PromoBannerSection({ settings }: Props) {
  const record = asRecord(settings);
  const title = readString(record, "title", "Get Exclusive Travel Deals", 120);
  const subtitle = readString(
    record,
    "subtitle",
    "Stay inspired with curated offers from NGK Tours.",
    240,
  );
  const ctaText = readString(record, "ctaText", "Browse Tours", 80);
  const ctaHref = readString(record, "ctaHref", "/tours", 200);

  return (
    <section className="bg-slate-900 py-14 text-white">
      <div className="container flex flex-col items-start gap-4 md:flex-row md:items-center md:justify-between">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight md:text-3xl">{title}</h2>
          {subtitle ? <p className="mt-2 max-w-xl text-slate-300">{subtitle}</p> : null}
        </div>
        {ctaText && ctaHref ? (
          <Link
            href={ctaHref}
            className="inline-flex rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-500"
          >
            {ctaText}
          </Link>
        ) : null}
      </div>
    </section>
  );
}
