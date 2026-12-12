import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { PageSectionEditorClient } from "@/components/cms/pages/PageSectionEditorClient";
import { getCachedVerifiedCmsContext } from "@/lib/auth/staff-auth";
import { canManageCmsPages } from "@/lib/cms/pages-permissions";
import { loadCmsDestinations } from "@/lib/cms/media";
import { parseCmsPageEditor } from "@/lib/cms/pages/parse-admin-page";
import { getCachedSupabaseServerClient } from "@/lib/supabase/server";
import "@/styles/pages/cms/page-editor.css";
import "@/styles/pages/home/hero.css";
import "@/styles/categories/flights/flight-card.css";
import "@/styles/categories/stays/stay-card.css";
import "@/styles/categories/tours/tour-poster.css";
import "@/styles/categories/tours/tour-card.css";
import "@/styles/categories/packages/package-card.css";
import "@/styles/categories/cars/car-specific.css";
import "@/styles/categories/esim/esim-card.css";
import "@/styles/categories/blog/blog-post.css";
import "@/styles/categories/blog/blog-feature.css";
import "@/styles/pages/home/mobile-apps.css";

type PageProps = {
  params: Promise<{ slug: string }>;
};

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  return {
    title: `Page Editor · ${slug}`,
  };
}

export default async function CmsPageEditorPage({ params }: PageProps) {
  const { slug } = await params;
  const staff = await getCachedVerifiedCmsContext();

  if (!staff) {
    redirect("/cmsadmin");
  }

  if (!canManageCmsPages(staff)) {
    redirect("/cmsadmin/dashboard");
  }

  const supabase = await getCachedSupabaseServerClient();
  const [{ data, error }, destinationsResult] = await Promise.all([
    supabase.rpc("admin_get_cms_page_editor", { p_slug: slug }),
    loadCmsDestinations(supabase),
  ]);

  if (error) {
    const code = error.code ?? "";
    const message = error.message ?? "";
    const missing =
      code === "PGRST202" ||
      code === "42883" ||
      /could not find the function|does not exist/i.test(message);
    if (missing) {
      redirect("/cmsadmin/dashboard/content/pages");
    }
    notFound();
  }

  const page = parseCmsPageEditor(data);
  if (!page) {
    notFound();
  }

  return (
    <PageSectionEditorClient
      page={page}
      destinations={destinationsResult.destinations}
    />
  );
}
