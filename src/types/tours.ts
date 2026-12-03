export type TourCategory =
  | "adventure"
  | "cultural"
  | "beach"
  | "city"
  | "wildlife"
  | "cruise";

export type Destination = {
  id: string;
  name: string;
  country: string;
  slug: string;
};

export type TourItineraryActivity = {
  title: string;
  description: string;
  image?: string;
};

export type TourItineraryDay = {
  day: number;
  title: string;
  location: string;
  activities: TourItineraryActivity[];
};

export type TourDeparture = {
  id: string;
  tourId: string;
  date: string; // YYYY-MM-DD
  priceAdult: number;
  priceChild: number;
  seats: number;
};

/** Tours = day trips / activities. Packages = multi-day holiday packages. */
export type ProductKind = "tour" | "package";

export type Tour = {
  id: string;
  slug: string;
  /** Homepage / legacy IDs that also resolve to this product */
  aliases?: string[];
  kind: ProductKind;
  title: string;
  destinationId: string;
  location: string;
  category: TourCategory;
  image: string;
  gallery: string[];
  /** Optional tour highlight video (YouTube URL or direct mp4/webm). */
  videoUrl?: string;
  description: string;
  durationDays: number;
  durationNights: number;
  rating: number;
  reviewCount: number;
  currency: string;
  priceAdult: number;
  priceChild: number;
  discount?: number;
  inclusions: string[];
  exclusions: string[];
  itinerary: TourItineraryDay[];
  cancellationPolicy: string;
  maxAdults: number;
  maxChildren: number;
  featured?: boolean;
};

export type PassengerTitle = "Mr" | "Mrs" | "Ms" | "Miss" | "Dr";

export type Passenger = {
  id: string;
  type: "adult" | "child";
  title: PassengerTitle;
  firstName: string;
  lastName: string;
  isLead?: boolean;
};

export type PrimaryGuest = {
  title: PassengerTitle | "";
  firstName: string;
  lastName: string;
  email: string;
  countryCode: string;
  phone: string;
};

export type PaymentMethodId =
  | "stripe"
  | "pay_later"
  | "paypal"
  | "bank_transfer"
  | "wallet";

export type PaymentMethod = {
  id: PaymentMethodId;
  label: string;
  description: string;
};

export type BookingPricing = {
  currency: string;
  adultUnit: number;
  childUnit: number;
  adults: number;
  children: number;
  subtotal: number;
  discountAmount: number;
  promoCode?: string;
  total: number;
};

export type BookingSession = {
  id: string;
  tourId: string;
  tourSlug: string;
  tourTitle: string;
  tourImage: string;
  location: string;
  date: string;
  adults: number;
  children: number;
  currency: string;
  priceAdult: number;
  priceChild: number;
  holdExpiresAt: number;
  createdAt: number;
};

export type BookingStatus = "draft" | "pending_payment" | "unpaid" | "paid" | "cancelled";

export type Booking = {
  id: string;
  code: string;
  sessionId: string;
  tourId: string;
  tourSlug: string;
  tourTitle: string;
  tourImage: string;
  location: string;
  date: string;
  bookingDate: string;
  status: BookingStatus;
  paymentMethod: PaymentMethodId;
  paymentStatus: "Unpaid" | "Paid" | "Pending";
  primaryGuest: PrimaryGuest;
  travelers: Passenger[];
  specialRequests?: string;
  pricing: BookingPricing;
};

export type TourSearchParams = {
  destination?: string;
  date?: string;
  adults?: number;
  children?: number;
  duration?: string;
  type?: string;
  name?: string;
  minPrice?: number;
  maxPrice?: number;
  ratings?: number[];
  durations?: number[];
  inclusions?: string[];
  exclusions?: string[];
  sort?: "price_asc" | "price_desc" | "rating_desc" | "duration_asc";
};

export type TourFiltersState = {
  nameSearch: string;
  minPrice: number;
  maxPrice: number;
  ratings: number[];
  durations: number[];
  inclusions: string[];
  exclusions: string[];
};
