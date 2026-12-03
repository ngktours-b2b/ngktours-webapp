export type Airport = {
  code: string;
  city: string;
  name: string;
  country: string;
};

export const airports: Airport[] = [
  { code: "DXB", city: "Dubai", name: "Dubai International", country: "United Arab Emirates" },
  { code: "AUH", city: "Abu Dhabi", name: "Abu Dhabi International", country: "United Arab Emirates" },
  { code: "SHJ", city: "Sharjah", name: "Sharjah International", country: "United Arab Emirates" },
  { code: "LHR", city: "London", name: "Heathrow", country: "United Kingdom" },
  { code: "LGW", city: "London", name: "Gatwick", country: "United Kingdom" },
  { code: "JFK", city: "New York", name: "John F. Kennedy", country: "United States" },
  { code: "CDG", city: "Paris", name: "Charles de Gaulle", country: "France" },
  { code: "IST", city: "Istanbul", name: "Istanbul Airport", country: "Turkey" },
  { code: "DOH", city: "Doha", name: "Hamad International", country: "Qatar" },
  { code: "SIN", city: "Singapore", name: "Changi", country: "Singapore" },
  { code: "BKK", city: "Bangkok", name: "Suvarnabhumi", country: "Thailand" },
  { code: "KUL", city: "Kuala Lumpur", name: "Kuala Lumpur International", country: "Malaysia" },
  { code: "DEL", city: "New Delhi", name: "Indira Gandhi International", country: "India" },
  { code: "BOM", city: "Mumbai", name: "Chhatrapati Shivaji Maharaj", country: "India" },
  { code: "CAI", city: "Cairo", name: "Cairo International", country: "Egypt" },
  { code: "JED", city: "Jeddah", name: "King Abdulaziz International", country: "Saudi Arabia" },
  { code: "RUH", city: "Riyadh", name: "King Khalid International", country: "Saudi Arabia" },
  { code: "MED", city: "Madinah", name: "Prince Mohammad Bin Abdulaziz", country: "Saudi Arabia" },
  { code: "AMS", city: "Amsterdam", name: "Schiphol", country: "Netherlands" },
  { code: "FRA", city: "Frankfurt", name: "Frankfurt Airport", country: "Germany" },
];

export function searchAirports(query: string): Airport[] {
  const q = query.trim().toLowerCase();
  if (q.length < 1) return airports.slice(0, 8);
  return airports
    .filter(
      (a) =>
        a.code.toLowerCase().includes(q) ||
        a.city.toLowerCase().includes(q) ||
        a.name.toLowerCase().includes(q) ||
        a.country.toLowerCase().includes(q),
    )
    .slice(0, 10);
}
