import { featuredCars } from "@/data/mock/featuredCars";
import type {
  TransferCarType,
  TransferExtra,
  TransferServiceClass,
  TransferVehicle,
} from "@/types/transfers";

const TYPE_MAP: Record<string, TransferCarType> = {
  Mazda: "Sedan",
  Dodge: "Sedan",
  Volkswagen: "Economy",
  Mini: "Economy",
  Mercedes: "Luxury",
  BMW: "Luxury",
  Toyota: "SUV",
  Hyundai: "Economy",
  Ford: "SUV",
  Audi: "Luxury",
};

function inferType(brand: string, title: string): TransferCarType {
  if (/van|bus|speedboat/i.test(title)) return "Van";
  if (/suv|range|x5|q7|cruiser/i.test(title)) return "SUV";
  return TYPE_MAP[brand] ?? "Sedan";
}

function inferClass(carType: TransferCarType, title: string): TransferServiceClass {
  if (/shared|bus/i.test(title)) return "Shared";
  if (carType === "Luxury" || /mercedes|bmw|audi|luxury/i.test(title)) return "Luxury";
  return "Private";
}

const DEFAULT_INCLUSIONS = [
  "Professional driver",
  "Flight tracking",
  "Meet at arrivals",
  "Bottled water",
  "Air conditioning",
];

const DEFAULT_EXCLUSIONS = ["Gratuities", "Child seats (on request)", "Extra stops"];

export const TRANSFER_EXTRAS: TransferExtra[] = [
  { id: "meet_and_greet", label: "Meet & Greet", price: 15 },
  { id: "wifi", label: "In-car WiFi", price: 8 },
  { id: "wheelchair", label: "Wheelchair accessible", price: 20 },
];

function toVehicle(
  input: {
    id: string;
    slug: string;
    aliases?: string[];
    title: string;
    brand: string;
    model: string;
    year: string;
    location: string;
    image: string;
    passengers: number;
    baggage: number;
    transmission: string;
    fuelType: string;
    currency: string;
    price: number;
    rating: number;
    refundable?: boolean;
  },
): TransferVehicle {
  const carType = inferType(input.brand, input.title);
  const serviceClass = inferClass(carType, input.title);
  return {
    ...input,
    gallery: [input.image],
    description: `Private airport transfer in a ${input.title}. Professional driver, fixed price, and meet at arrivals.`,
    carType,
    serviceClass,
    doors: carType === "Van" ? 4 : 4,
    freeCancellationHours: input.refundable ? 4 : undefined,
    rideTimeMinutes: 25,
    waitTimeMinutes: 30,
    amenities: ["Air conditioning", "Bottled water", "Flight tracking", "Free cancellation window"],
    inclusions: DEFAULT_INCLUSIONS,
    exclusions: DEFAULT_EXCLUSIONS,
    cancellationPolicy: input.refundable
      ? "Free cancellation up to 4 hours before pickup."
      : "Non-refundable rate. Changes subject to supplier approval.",
    featured: true,
  };
}

export const transfersCatalog: TransferVehicle[] = featuredCars
  .filter((c) => c.type === "transfer")
  .map((c) =>
    toVehicle({
      id: `transfer-${c.id}`,
      slug: `${c.brand.toLowerCase().replace(/\s+/g, "-")}-${c.id}`,
      aliases: [c.id, String(c.id)],
      title: c.title,
      brand: c.brand,
      model: c.model,
      year: c.year,
      location: c.location,
      image: c.image,
      passengers: c.passengers,
      baggage: c.baggage,
      transmission: c.transmission,
      fuelType: c.fuelType,
      currency: c.currency,
      price: c.price,
      rating: c.rating,
      refundable: c.refundable,
    }),
  );

const extras: TransferVehicle[] = [
  toVehicle({
    id: "transfer-van-dxb",
    slug: "mercedes-v-class-dxb",
    aliases: ["van-dxb"],
    title: "Mercedes V-Class or similar",
    brand: "Mercedes",
    model: "V-Class or similar",
    year: "2024",
    location: "Dubai",
    image: "/featured/cars/cars-161-878568b063.jpg",
    passengers: 7,
    baggage: 7,
    transmission: "Automatic",
    fuelType: "Petrol",
    currency: "USD",
    price: 148,
    rating: 4.9,
    refundable: true,
  }),
  toVehicle({
    id: "transfer-suv-auh",
    slug: "toyota-land-cruiser-auh",
    aliases: ["suv-auh"],
    title: "Toyota Land Cruiser or similar",
    brand: "Toyota",
    model: "Land Cruiser or similar",
    year: "2024",
    location: "Abu Dhabi",
    image: "/featured/cars/cars-171-127d62fdbd.jpg",
    passengers: 6,
    baggage: 5,
    transmission: "Automatic",
    fuelType: "Petrol",
    currency: "USD",
    price: 120,
    rating: 4.8,
    refundable: true,
  }),
  toVehicle({
    id: "transfer-shared-bus",
    slug: "shared-bus-dxb",
    aliases: ["shared-bus"],
    title: "Shared - Bus",
    brand: "Mercedes",
    model: "Sprinter Bus",
    year: "2024",
    location: "Dubai",
    image: "/featured/cars/cars-143-127d62fdbd.jpg",
    passengers: 15,
    baggage: 15,
    transmission: "Automatic",
    fuelType: "Diesel",
    currency: "USD",
    price: 61.8,
    rating: 4.5,
    refundable: true,
  }),
];

for (const item of extras) {
  if (!transfersCatalog.some((v) => v.id === item.id || v.slug === item.slug)) {
    transfersCatalog.push(item);
  }
}
