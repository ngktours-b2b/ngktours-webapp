import Link from "next/link";
import { MaterialIcon } from "@/components/ui/MaterialIcon";
import { BRAND_NAME } from "@/lib/brand";

type StorefrontDashboardPlaceholderProps = {
  title: string;
  greetingName: string;
  workspaceLabel: string;
};

export function StorefrontDashboardPlaceholder({
  title,
  greetingName,
  workspaceLabel,
}: StorefrontDashboardPlaceholderProps) {
  return (
    <div className="mx-auto max-w-xl rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-xs sm:p-10">
      <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-indigo-50 text-indigo-700">
        <MaterialIcon name="construction" className="text-[28px]" />
      </div>
      <span className="inline-flex rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1 text-[11px] font-semibold uppercase tracking-wide text-indigo-700">
        Coming Soon
      </span>
      <h1 className="mt-4 text-2xl font-bold tracking-tight text-slate-900">{title}</h1>
      <p className="mt-2 text-sm leading-relaxed text-slate-600">
        Hi {greetingName}. Your {BRAND_NAME} {workspaceLabel} will appear here based on your roles
        and permissions. Login already works — the full dashboard is next.
      </p>
      <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:justify-center">
        <Link
          href="/myaccount"
          className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
        >
          Back to My Account
        </Link>
        <Link
          href="/"
          className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-700"
        >
          Browse Storefront
        </Link>
      </div>
    </div>
  );
}
