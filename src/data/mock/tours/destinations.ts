import type { Destination } from "@/types/tours";

export const destinations: Destination[] = [
  { id: "dest-dubai", name: "Dubai", country: "UAE", slug: "dubai" },
  { id: "dest-abu-dhabi", name: "Abu Dhabi", country: "UAE", slug: "abu-dhabi" },
  { id: "dest-istanbul", name: "Istanbul", country: "Turkey", slug: "istanbul" },
  { id: "dest-cairo", name: "Cairo", country: "Egypt", slug: "cairo" },
  { id: "dest-bali", name: "Bali", country: "Indonesia", slug: "bali" },
  { id: "dest-maldives", name: "Maldives", country: "Maldives", slug: "maldives" },
  { id: "dest-paris", name: "Paris", country: "France", slug: "paris" },
  { id: "dest-london", name: "London", country: "UK", slug: "london" },
  { id: "dest-bangkok", name: "Bangkok", country: "Thailand", slug: "bangkok" },
  { id: "dest-singapore", name: "Singapore", country: "Singapore", slug: "singapore" },
  { id: "dest-barcelona", name: "Barcelona", country: "Spain", slug: "barcelona" },
  { id: "dest-cappadocia", name: "Cappadocia", country: "Turkey", slug: "cappadocia" },
  { id: "dest-petra", name: "Petra", country: "Jordan", slug: "petra" },
];

export const destinationNames = destinations.map((d) => d.name);
