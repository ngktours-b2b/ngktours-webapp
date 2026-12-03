"use client";

import { useEffect, useState } from "react";
import { HotelBookingForm } from "@/components/hotels/HotelBookingForm";
import { CheckoutFunnelSkeleton } from "@/components/ui/PageSkeletons";
import { useHotelsBookingStore } from "@/lib/hotels/booking-store";
import { getHotelBookingSession } from "@/services/hotels/booking";
import type { HotelBookingSession } from "@/types/hotels";

export function HotelBookingPageClient({ sessionId }: { sessionId: string }) {
  const { draft, setSession } = useHotelsBookingStore();
  const [session, setLocalSession] = useState<HotelBookingSession | null>(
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
      const loaded = await getHotelBookingSession(sessionId);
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
      <div className="hotels-booking">
        <div className="tb-shell py-16 text-center text-slate-600">Booking session not found.</div>
      </div>
    );
  }

  return (
    <div className="hotels-booking">
      <HotelBookingForm session={session} />
    </div>
  );
}
