"use client";

import { useEffect, useState } from "react";
import { TransferInvoiceView } from "@/components/transfers/TransferInvoiceView";
import { InvoiceSkeleton } from "@/components/ui/PageSkeletons";
import { useTransfersBookingStore } from "@/lib/transfers/booking-store";
import { getTransferInvoice } from "@/services/transfers/booking";
import type { TransferBooking } from "@/types/transfers";

export function TransferInvoicePageClient({ code }: { code: string }) {
  const { draft } = useTransfersBookingStore();
  const [booking, setBooking] = useState<TransferBooking | null>(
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
      const loaded = await getTransferInvoice(code);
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
      <div className="transfers-invoice">
        <div className="ti-shell py-16 text-center text-slate-600">Invoice not found.</div>
      </div>
    );
  }

  return (
    <div className="transfers-invoice">
      <TransferInvoiceView booking={booking} />
    </div>
  );
}
