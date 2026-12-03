"use client";

import { useEffect, useState } from "react";
import { TourBookingForm } from "@/components/tours/TourBookingForm";
import { CheckoutFunnelSkeleton } from "@/components/ui/PageSkeletons";
import { useToursBookingStore } from "@/lib/tours/booking-store";
import { getBookingSession } from "@/services/tours/booking";
import type { BookingSession } from "@/types/tours";

export function TourBookingPageClient({ sessionId }: { sessionId: string }) {
  const { draft, setSession } = useToursBookingStore();
  const [session, setLocalSession] = useState<BookingSession | null>(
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
      const loaded = await getBookingSession(sessionId);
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
      <div className="tours-booking">
        <div className="tb-shell py-16 text-center text-slate-600">Booking session not found.</div>
      </div>
    );
  }

  return (
    <div className="tours-booking">
      <TourBookingForm session={session} />
    </div>
  );
}
