import { redirect } from "next/navigation";

export default function TmsRbacRedirectPage() {
  redirect("/cmsadmin/dashboard/rbac?portal=tms");
}
