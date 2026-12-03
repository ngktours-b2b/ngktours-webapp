export type FeaturedPackage = {
  id: string;
  slug: string;
  title: string;
  location: string;
  image: string;
  days: number;
  nights: number;
  price: number;
  currency: string;
  discount?: number;
  rating: number;
};

/** Homepage Featured Packages — distinct from Featured Tours. */
export const featuredPackages: FeaturedPackage[] = [
  {
    id: "1",
    slug: "dubai-city-highlights",
    title: "Dubai City Highlights",
    location: "Dubai, UAE",
    image: "/featured/tours/tours-051-b44ea6543e.jpg",
    days: 3,
    nights: 2,
    price: 299,
    currency: "USD",
    discount: 15,
    rating: 4.8,
  },
  {
    id: "2",
    slug: "desert-safari-adventure",
    title: "Desert Safari Adventure",
    location: "Abu Dhabi, UAE",
    image: "/featured/tours/tours-046-5cf4f5f584.jpg",
    days: 1,
    nights: 0,
    price: 89,
    currency: "USD",
    rating: 4.9,
  },
  {
    id: "3",
    slug: "istanbul-cultural-escape",
    title: "Istanbul Cultural Escape",
    location: "Istanbul, Turkey",
    image: "/featured/tours/tours-012-d47952c0dd.jpg",
    days: 5,
    nights: 4,
    price: 549,
    currency: "USD",
    discount: 10,
    rating: 4.7,
  },
  {
    id: "4",
    slug: "maldives-island-retreat",
    title: "Maldives Island Retreat",
    location: "Malé, Maldives",
    image: "/featured/tours/tours-039-61a6768654.jpg",
    days: 7,
    nights: 6,
    price: 1299,
    currency: "USD",
    rating: 4.9,
  },
  {
    id: "5",
    slug: "cairo-pyramids",
    title: "Cairo & Pyramids",
    location: "Cairo, Egypt",
    image: "/featured/tours/tours-025-f2b1f228f7.jpg",
    days: 4,
    nights: 3,
    price: 420,
    currency: "USD",
    discount: 20,
    rating: 4.6,
  },
  {
    id: "6",
    slug: "bali-paradise-tour",
    title: "Bali Paradise Tour",
    location: "Bali, Indonesia",
    image: "/featured/tours/tours-026-b657e9d008.jpg",
    days: 6,
    nights: 5,
    price: 699,
    currency: "USD",
    rating: 4.8,
  },
];
