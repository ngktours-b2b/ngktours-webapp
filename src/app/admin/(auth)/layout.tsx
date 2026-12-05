import type { Metadata } from "next";
import type { ReactNode } from "react";

export const instant = false;

export const metadata: Metadata = {
  title: "Admin Authentication",
  robots: {
    index: false,
    follow: false,
  },
};

export default function AdminAuthLayout({ children }: { children: ReactNode }) {
  return (
    <main className="min-h-screen w-full bg-slate-50 px-4 py-12 flex items-center justify-center">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
        {children}
      </div>
    </main>
  );
}
