"use client";

import { useEffect, useState } from "react";
import { TourInvoiceView } from "@/components/tours/TourInvoiceView";
import { InvoiceSkeleton } from "@/components/ui/PageSkeletons";
import { useToursBookingStore } from "@/lib/tours/booking-store";
import { getInvoice } from "@/services/tours/booking";
import type { Booking } from "@/types/tours";

export function TourInvoicePageClient({ code }: { code: string }) {
  const { draft } = useToursBookingStore();
  const [booking, setBooking] = useState<Booking | null>(
    draft.lastBooking?.code.toLowerCase() === code.toLowerCase() ? draft.lastBooking : null,
  );
  const [loading, setLoading] = useState(!booking);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (draft.lastBooking?.code.toLowerCase() === code.toLowerCase()) {
        setBooking(draft.lastBooking);
        setLoading(false);
        return;
      }
      const loaded = await getInvoice(code);
      if (cancelled) return;
      setBooking(loaded);
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [code, draft.lastBooking]);

  if (loading) {
    return <InvoiceSkeleton showHero={false} />;
  }

  if (!booking) {
    return (
      <div className="tours-invoice">
        <div className="container py-16 text-center text-slate-600">Invoice not found.</div>
      </div>
    );
  }

  return (
    <div className="tours-invoice">
      <div className="container">
        <TourInvoiceView booking={booking} />
      </div>
    </div>
  );
}
