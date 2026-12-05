import Link from "next/link";

export default function HotelNotFound() {
  return (
    <div className="container py-20 text-center">
      <h1 className="text-2xl font-semibold mb-2">Hotel not found</h1>
      <p className="text-slate-600 mb-6">This stay is unavailable or the link is incorrect.</p>
      <Link href="/NGK-hotels" className="btn">
        Back to NGK Hotels
      </Link>
    </div>
  );
}
