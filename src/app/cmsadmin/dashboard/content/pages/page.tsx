import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PagesListClient } from "@/components/cms/pages/PagesListClient";
import { getCachedVerifiedCmsContext } from "@/lib/auth/staff-auth";
import { canManageCmsPages } from "@/lib/cms/pages-permissions";
import { parseCmsPageList } from "@/lib/cms/pages/parse-admin-page";
import { getCachedSupabaseServerClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Pages",
};

function isMissingRpcError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  const code = error.code ?? "";
  const message = error.message ?? "";
  return (
    code === "PGRST202" ||
    code === "42883" ||
    /could not find the function|does not exist/i.test(message)
  );
}

export default async function CmsPagesListPage() {
  const staff = await getCachedVerifiedCmsContext();

  if (!staff) {
    redirect("/cmsadmin");
  }

  if (!canManageCmsPages(staff)) {
    redirect("/cmsadmin/dashboard");
  }

  const supabase = await getCachedSupabaseServerClient();
  const { data, error } = await supabase.rpc("admin_list_cms_pages");

  const migrationPending = isMissingRpcError(error);
  const pages = migrationPending || error ? [] : parseCmsPageList(data);

  return <PagesListClient initialPages={pages} migrationPending={migrationPending} />;
}
