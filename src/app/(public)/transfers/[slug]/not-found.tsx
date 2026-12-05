import Link from "next/link";

export default function TransferNotFound() {
  return (
    <div className="container py-20 text-center">
      <h1 className="text-2xl font-semibold mb-2">Transfer not found</h1>
      <p className="text-slate-600 mb-6">This vehicle is unavailable or the link is incorrect.</p>
      <Link href="/transfers" className="btn">
        Back to Transfers
      </Link>
    </div>
  );
}
