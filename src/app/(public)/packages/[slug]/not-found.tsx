import Link from "next/link";

export default function PackageNotFound() {
  return (
    <div className="container py-20 text-center">
      <h1 className="text-2xl font-semibold text-slate-900">Package not found</h1>
      <p className="mt-2 text-slate-600">This package may have been removed or the link is outdated.</p>
      <Link href="/packages" className="mt-6 inline-flex text-[var(--color-primary)] underline">
        Browse packages
      </Link>
    </div>
  );
}
