"use client";

import { useEffect, useState } from "react";
import { TransferBookingForm } from "@/components/transfers/TransferBookingForm";
import { CheckoutFunnelSkeleton } from "@/components/ui/PageSkeletons";
import { useTransfersBookingStore } from "@/lib/transfers/booking-store";
import { getTransferBookingSession } from "@/services/transfers/booking";
import type { TransferBookingSession } from "@/types/transfers";

export function TransferBookingPageClient({ sessionId }: { sessionId: string }) {
  const { draft, setSession } = useTransfersBookingStore();
  const [session, setLocalSession] = useState<TransferBookingSession | null>(
    draft.session?.id === sessionId ? draft.session : null,
  );
  const [loading, setLoading] = useState(!session);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (draft.session?.id === sessionId) {
        setLocalSession(draft.session);
        setLoading(false);
        return;
      }
      const loaded = await getTransferBookingSession(sessionId);
      if (cancelled) return;
      if (loaded) {
        setLocalSession(loaded);
        setSession(loaded);
      }
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [sessionId, draft.session, setSession]);

  if (loading) {
    return <CheckoutFunnelSkeleton step="travellers" showHero={false} />;
  }

  if (!session) {
    return (
      <div className="transfers-booking">
        <div className="tb-shell py-16 text-center text-slate-600">Booking session not found.</div>
      </div>
    );
  }

  return (
    <div className="transfers-booking">
      <TransferBookingForm session={session} />
    </div>
  );
}
