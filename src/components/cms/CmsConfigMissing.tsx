import Link from "next/link";
import { MaterialIcon } from "@/components/ui/MaterialIcon";

type CmsConfigMissingProps = {
  title?: string;
};

/**
 * Shown when CMS/admin auth routes cannot start because required Supabase
 * public environment variables are missing from the deployment.
 */
export function CmsConfigMissing({
  title = "CMS authentication is not configured",
}: CmsConfigMissingProps) {
  return (
    <div
      role="alert"
      className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-4 text-sm text-amber-950"
    >
      <div className="flex items-start gap-2.5">
        <MaterialIcon name="warning" className="mt-0.5 text-[20px] text-amber-600" />
        <div className="space-y-2">
          <p className="font-semibold">{title}</p>
          <p className="text-amber-900/90">
            Set these variables in the Vercel project settings (Production + Preview), then
            redeploy:
          </p>
          <ul className="list-disc space-y-1 ps-5 font-mono text-xs text-amber-950">
            <li>NEXT_PUBLIC_SUPABASE_URL</li>
            <li>NEXT_PUBLIC_SUPABASE_ANON_KEY</li>
            <li>SUPABASE_SERVICE_ROLE_KEY (server only)</li>
            <li>NEXT_PUBLIC_SITE_URL (your Vercel or custom domain URL)</li>
          </ul>
          <p className="text-amber-900/90">
            Media/R2 variables are optional for sign-in, but required for the Media Gallery.
          </p>
          <Link href="/" className="inline-flex text-xs font-semibold text-blue-700 hover:underline">
            Back to storefront
          </Link>
        </div>
      </div>
    </div>
  );
}
