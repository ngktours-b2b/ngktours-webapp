import type { Metadata } from "next";
import "@/styles/pages/home/hero.css";
import "@/styles/categories/tours/tour-card.css";
import "@/styles/categories/packages/package-card.css";

import { PageSectionsRenderer } from "@/components/storefront/PageSectionsRenderer";
import { loadCmsDestinations } from "@/lib/cms/media";
import { defaultSectionsForSlug } from "@/lib/cms/pages/default-layouts";
import { loadPublishedPageLayout } from "@/lib/cms/pages/load-published-page";
import { getOptionalSupabasePublicEnv } from "@/lib/env";
import { createOptionalSupabaseServerClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Destinations",
};

export default async function DestinationsIndexPage() {
  const fallbackSections = defaultSectionsForSlug("all-destinations") ?? [];

  if (!getOptionalSupabasePublicEnv()) {
    return (
      <PageSectionsRenderer
        sections={fallbackSections}
        context={{
          pageSlug: "all-destinations",
          pageKind: "standard",
          destinations: [],
          mode: "public",
        }}
      />
    );
  }

  const supabase = await createOptionalSupabaseServerClient();
  if (!supabase) {
    return (
      <PageSectionsRenderer
        sections={fallbackSections}
        context={{
          pageSlug: "all-destinations",
          pageKind: "standard",
          destinations: [],
          mode: "public",
        }}
      />
    );
  }

  const [layout, destinationsResult] = await Promise.all([
    loadPublishedPageLayout(supabase, "all-destinations"),
    loadCmsDestinations(supabase),
  ]);

  return (
    <PageSectionsRenderer
      sections={layout.sections}
      context={{
        pageSlug: layout.slug,
        pageKind: layout.pageKind,
        destinations: destinationsResult.destinations,
        mode: "public",
      }}
    />
  );
}
