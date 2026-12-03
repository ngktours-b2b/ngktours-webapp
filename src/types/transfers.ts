export type TransferCarType = "Sedan" | "SUV" | "Van" | "Luxury" | "Economy";

export type TransferExtraId = "meet_and_greet" | "wifi" | "wheelchair";

export type TransferExtra = {
  id: TransferExtraId;
  label: string;
  price: number;
};

export type TransferServiceClass = "Private" | "Shared" | "Luxury";

export type TransferVehicle = {
  id: string;
  slug: string;
  aliases?: string[];
  title: string;
  brand: string;
  model: string;
  year: string;
  location: string;
  image: string;
  gallery: string[];
  description: string;
  carType: TransferCarType;
  serviceClass: TransferServiceClass;
  passengers: number;
  baggage: number;
  doors: number;
  transmission: string;
  fuelType: string;
  currency: string;
  price: number;
  rating: number;
  refundable?: boolean;
  freeCancellationHours?: number;
  rideTimeMinutes?: number;
  waitTimeMinutes?: number;
  amenities: string[];
  inclusions: string[];
  exclusions: string[];
  cancellationPolicy: string;
  featured?: boolean;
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

export type TransferPassenger = {
  id: string;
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

export type TransferDetails = {
  airline: string;
  flightNumber: string;
  pickupTime: string;
  passengers: number;
  pickupAddress?: string;
  dropoffAddress?: string;
  bags: number;
  extras: TransferExtraId[];
};

export type TransferBookingPricing = {
  currency: string;
  transferPrice: number;
  extrasTotal: number;
  discountAmount: number;
  promoCode?: string;
  total: number;
};

export type TransferBookingSession = {
  id: string;
  vehicleId: string;
  vehicleSlug: string;
  vehicleTitle: string;
  vehicleImage: string;
  location: string;
  pickup: string;
  dropoff: string;
  date: string;
  time: string;
  passengers: number;
  currency: string;
  price: number;
  selectedExtras: TransferExtraId[];
  holdExpiresAt: number;
  createdAt: number;
};

export type TransferBookingStatus = "draft" | "pending_payment" | "unpaid" | "paid" | "cancelled";

export type TransferBooking = {
  id: string;
  code: string;
  sessionId: string;
  vehicleId: string;
  vehicleSlug: string;
  vehicleTitle: string;
  vehicleImage: string;
  location: string;
  pickup: string;
  dropoff: string;
  date: string;
  time: string;
  bookingDate: string;
  status: TransferBookingStatus;
  paymentMethod: PaymentMethodId;
  paymentStatus: "Unpaid" | "Paid" | "Pending";
  primaryGuest: PrimaryGuest;
  travelers: TransferPassenger[];
  transferDetails: TransferDetails;
  specialRequests?: string;
  pricing: TransferBookingPricing;
};

export type TransferSearchParams = {
  pickup?: string;
  dropoff?: string;
  date?: string;
  time?: string;
  passengers?: number;
  name?: string;
  carTypes?: TransferCarType[];
  minPassengers?: number;
  sort?: "price_asc" | "price_desc" | "rating_desc" | "passengers_desc";
};
