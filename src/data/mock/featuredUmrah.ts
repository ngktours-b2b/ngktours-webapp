export type FeaturedUmrah = {
  id: string;
  title: string;
  location: string;
  image: string;
  days: number;
  nights: number;
  price: number;
  currency: string;
  discount?: number;
};

export const featuredUmrah: FeaturedUmrah[] = [
  {
    id: "1",
    title: "Economy Umrah Package",
    location: "Makkah & Madinah",
    image: "/featured/umrah/umrah-001.jpg",
    days: 10,
    nights: 9,
    price: 999,
    currency: "USD",
    discount: 10,
  },
  {
    id: "2",
    title: "Premium Umrah Experience",
    location: "Makkah & Madinah",
    image: "/featured/umrah/umrah-002.jpg",
    days: 14,
    nights: 13,
    price: 1899,
    currency: "USD",
  },
  {
    id: "3",
    title: "Family Umrah Package",
    location: "Makkah & Madinah",
    image: "/featured/umrah/umrah-003.jpg",
    days: 12,
    nights: 11,
    price: 2499,
    currency: "USD",
    discount: 15,
  },
  {
    id: "4",
    title: "Ramadan Umrah Special",
    location: "Makkah & Madinah",
    image: "/featured/umrah/umrah-004.jpg",
    days: 15,
    nights: 14,
    price: 2199,
    currency: "USD",
  },
];
