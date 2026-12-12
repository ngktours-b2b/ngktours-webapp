import Link from "next/link";

export default function DestinationNotFound() {
  return (
    <div className="container py-16 text-center">
      <h1 className="text-2xl font-semibold text-slate-900">Destination not found</h1>
      <p className="mt-2 text-sm text-slate-600">
        This destination is unavailable or no longer active.
      </p>
      <Link
        href="/destinations"
        className="mt-6 inline-flex rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
      >
        Browse destinations
      </Link>
    </div>
  );
}
