"use client";

import { useEffect, useState } from "react";
import { HotelInvoiceView } from "@/components/hotels/HotelInvoiceView";
import { InvoiceSkeleton } from "@/components/ui/PageSkeletons";
import { useHotelsBookingStore } from "@/lib/hotels/booking-store";
import { getHotelInvoice } from "@/services/hotels/booking";
import type { HotelBooking } from "@/types/hotels";

export function HotelInvoicePageClient({ code }: { code: string }) {
  const { draft } = useHotelsBookingStore();
  const [booking, setBooking] = useState<HotelBooking | null>(
    draft.lastBooking?.code.toUpperCase() === code.toUpperCase() ? draft.lastBooking : null,
  );
  const [loading, setLoading] = useState(!booking);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (draft.lastBooking?.code.toUpperCase() === code.toUpperCase()) {
        setBooking(draft.lastBooking);
        setLoading(false);
        return;
      }
      const loaded = await getHotelInvoice(code);
      if (!cancelled) {
        setBooking(loaded);
        setLoading(false);
      }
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
      <div className="hotels-invoice">
        <div className="ti-shell py-16 text-center text-slate-600">Invoice not found.</div>
      </div>
    );
  }

  return (
    <div className="hotels-invoice">
      <HotelInvoiceView booking={booking} />
    </div>
  );
}
