export type FeaturedStay = {
  id: string;
  title: string;
  location: string;
  image: string;
  stars: number;
  score: number;
  price: number;
  currency: string;
  discount?: number;
  amenities: string[];
};

export const featuredStays: FeaturedStay[] = [
  {
    id: "1",
    title: "Burj View Residences",
    location: "Downtown Dubai",
    image: "/featured/tours/tours-032-850911bfca.jpg",
    stars: 5,
    score: 9.2,
    price: 240,
    currency: "USD",
    discount: 12,
    amenities: ["Pool", "WiFi", "Breakfast"],
  },
  {
    id: "2",
    title: "Marina Bay Suites",
    location: "Dubai Marina",
    image: "/featured/tours/tours-062-dc643386d0.jpg",
    stars: 4,
    score: 8.7,
    price: 165,
    currency: "USD",
    amenities: ["Gym", "Parking", "WiFi"],
  },
  {
    id: "3",
    title: "Palm Ocean Hotel",
    location: "Palm Jumeirah",
    image: "/featured/tours/tours-053-9231ed1091.jpg",
    stars: 5,
    score: 9.5,
    price: 380,
    currency: "USD",
    discount: 8,
    amenities: ["Beach", "Spa", "Restaurant"],
  },
  {
    id: "4",
    title: "Old Town Boutique",
    location: "Al Fahidi, Dubai",
    image: "/featured/tours/tours-036-6a33ff8537.jpg",
    stars: 4,
    score: 8.4,
    price: 110,
    currency: "USD",
    amenities: ["WiFi", "Cafe", "AC"],
  },
];
