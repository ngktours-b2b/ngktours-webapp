import Link from "next/link";

export default function TourNotFound() {
  return (
    <div className="container py-16 text-center">
      <h1 className="text-2xl font-bold text-slate-900 mb-2">Tour not found</h1>
      <p className="text-slate-600 mb-6">This tour is not in the mock catalog.</p>
      <Link href="/tours" className="btn">
        Back to Tours
      </Link>
    </div>
  );
}
