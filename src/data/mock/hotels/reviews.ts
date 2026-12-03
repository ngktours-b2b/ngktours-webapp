import type { Hotel } from "@/types/hotels";

export type HotelReview = {
  id: string;
  author: string;
  country: string;
  date: string;
  rating: number;
  title: string;
  text: string;
  tripType: string;
};

/** Shared mock guest reviews (rating out of 10, matching NGK-Hotel-Single.html guest_rating). */
const SAMPLE_REVIEWS: HotelReview[] = [
  {
    id: "rv-1",
    author: "Sarah M.",
    country: "United Kingdom",
    date: "Oct 2026",
    rating: 9.6,
    title: "Outstanding stay with a view",
    text: "Spotless rooms, friendly staff at reception and a very quick check-in. The location is ideal for walking to the main attractions.",
    tripType: "Couples",
  },
  {
    id: "rv-2",
    author: "Ahmed K.",
    country: "Saudi Arabia",
    date: "Sep 2026",
    rating: 8.8,
    title: "Great value for the area",
    text: "Comfortable beds, good breakfast options and the pool was lovely in the evenings. Parking was easy to find.",
    tripType: "Family",
  },
  {
    id: "rv-3",
    author: "Priya S.",
    country: "India",
    date: "Sep 2026",
    rating: 9.1,
    title: "Calm and well maintained",
    text: "The room was larger than expected and the housekeeping team kept everything tidy. Would happily book again on our next trip.",
    tripType: "Solo",
  },
  {
    id: "rv-4",
    author: "James R.",
    country: "United States",
    date: "Aug 2026",
    rating: 8.4,
    title: "Good base for exploring",
    text: "Helpful concierge, decent gym and a quiet room away from the lift. Taxis were readily available outside the entrance.",
    tripType: "Business",
  },
];

/** Picks a stable slice of sample reviews per hotel so each property shows different guests. */
export function reviewsForHotel(hotel: Pick<Hotel, "id">, count = 4): HotelReview[] {
  const seed = Array.from(hotel.id).reduce((sum, ch) => sum + ch.charCodeAt(0), 0);
  const start = seed % SAMPLE_REVIEWS.length;
  return Array.from({ length: Math.min(count, SAMPLE_REVIEWS.length) }, (_, i) => {
    return SAMPLE_REVIEWS[(start + i) % SAMPLE_REVIEWS.length];
  });
}
