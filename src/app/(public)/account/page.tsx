import { redirect } from "next/navigation";

export default function AccountRedirectPage(): never {
  redirect("/myaccount");
}
