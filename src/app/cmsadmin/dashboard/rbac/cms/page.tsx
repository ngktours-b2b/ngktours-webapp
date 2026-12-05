import { redirect } from "next/navigation";

export default function CmsRbacRedirectPage() {
  redirect("/cmsadmin/dashboard/rbac?portal=cms");
}
