export type AccommodationType =
  | "Hotel"
  | "Apartment"
  | "Villa"
  | "Resort"
  | "Guest House"
  | "Hostel";

export type HotelRoomRate = {
  id: string;
  board: string;
  breakfastIncluded: boolean;
  refundable: boolean;
  freeCancellationUntil?: string;
  pricePerNight: number;
};

export type HotelRoom = {
  id: string;
  name: string;
  description: string;
  maxOccupancy: number;
  beds: string;
  image: string;
  rates: HotelRoomRate[];
};

export type Hotel = {
  id: string;
  slug: string;
  aliases?: string[];
  title: string;
  location: string;
  city: string;
  accommodationType: AccommodationType;
  image: string;
  gallery: string[];
  description: string;
  stars: number;
  score: number;
  reviewCount: number;
  currency: string;
  priceFrom: number;
  discount?: number;
  amenities: string[];
  rooms: HotelRoom[];
  cancellationPolicy: string;
  featured?: boolean;
};

export type SelectedHotelRoom = {
  roomId: string;
  roomName: string;
  rateId: string;
  board: string;
  refundable: boolean;
  pricePerNight: number;
  quantity: number;
};

export type PassengerTitle = "Mr" | "Mrs" | "Ms" | "Miss" | "Dr";

export type PrimaryGuest = {
  title: PassengerTitle | "";
  firstName: string;
  lastName: string;
  email: string;
  countryCode: string;
  phone: string;
};

export type RoomGuest = {
  id: string;
  roomIndex: number;
  title: PassengerTitle;
  firstName: string;
  lastName: string;
  isLead?: boolean;
};

export type PaymentMethodId =
  | "stripe"
  | "pay_later"
  | "paypal"
  | "bank_transfer"
  | "wallet";

export type HotelBookingPricing = {
  currency: string;
  nights: number;
  roomsSubtotal: number;
  taxesFees: number;
  discountAmount: number;
  promoCode?: string;
  total: number;
};

export type HotelBookingSession = {
  id: string;
  hotelId: string;
  hotelSlug: string;
  hotelTitle: string;
  hotelImage: string;
  location: string;
  checkIn: string;
  checkOut: string;
  nights: number;
  adults: number;
  children: number;
  roomsCount: number;
  nationality?: string;
  selectedRooms: SelectedHotelRoom[];
  currency: string;
  holdExpiresAt: number;
  createdAt: number;
};

export type HotelBookingStatus = "draft" | "pending_payment" | "unpaid" | "paid" | "cancelled";

export type HotelBooking = {
  id: string;
  code: string;
  sessionId: string;
  hotelId: string;
  hotelSlug: string;
  hotelTitle: string;
  hotelImage: string;
  location: string;
  checkIn: string;
  checkOut: string;
  nights: number;
  bookingDate: string;
  status: HotelBookingStatus;
  paymentMethod: PaymentMethodId;
  paymentStatus: "Unpaid" | "Paid" | "Pending";
  primaryGuest: PrimaryGuest;
  roomGuests: RoomGuest[];
  specialRequests?: string;
  selectedRooms: SelectedHotelRoom[];
  pricing: HotelBookingPricing;
};

export type HotelSearchParams = {
  destination?: string;
  checkIn?: string;
  checkOut?: string;
  adults?: number;
  children?: number;
  rooms?: number;
  nationality?: string;
  name?: string;
  minPrice?: number;
  maxPrice?: number;
  types?: AccommodationType[];
  stars?: number[];
  amenities?: string[];
  sort?: "price_asc" | "price_desc" | "rating_desc" | "stars_desc";
};
