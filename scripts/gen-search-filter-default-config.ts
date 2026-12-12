import { writeFileSync } from "node:fs";
import { join } from "node:path";

const tabs: Array<[string, string, string]> = [
  ["flights", "Flights", "flight_takeoff"],
  ["stays", "Stays", "apartment"],
  ["tours", "Tours", "explore"],
  ["packages", "Packages", "package_2"],
  ["cars", "Cars", "directions_car"],
  ["cruises", "Cruises", "directions_boat"],
  ["bus", "Bus", "directions_bus"],
  ["ferries", "Ferries", "directions_boat"],
  ["rail", "Rail", "train"],
];

const destinations = [
  "Dubai",
  "Abu Dhabi",
  "Istanbul",
  "Cairo",
  "Bali",
  "Maldives",
  "Paris",
  "London",
  "Bangkok",
  "Singapore",
];

const durations: Array<[string, string]> = [
  ["", "Any Duration"],
  ["1", "1 Day"],
  ["2-3", "2–3 Days"],
  ["4-7", "4–7 Days"],
  ["8-14", "8–14 Days"],
  ["15+", "15+ Days"],
];

const types: Array<[string, string]> = [
  ["", "Any Type"],
  ["adventure", "Adventure"],
  ["cultural", "Cultural"],
  ["beach", "Beach & Relax"],
  ["city", "City Tours"],
  ["wildlife", "Wildlife"],
  ["cruise", "Cruise"],
];

const inclusions = [
  "Complimentary Breakfast",
  "Lunch",
  "Dinner",
  "Transportation",
  "Professional Tour Guide",
  "Hotel Pickup and Drop-off",
  "Entrance Fees",
  "WiFi Access",
  "Air Conditioning",
  "Parking",
];

const exclusions = [
  "Food and drinks",
  "Hotel pickup and drop-off",
  "Gratuities",
  "Personal expenses",
  "Travel insurance",
  "Alcoholic beverages",
];

const L = (en: string) => ({ en });
const opt = (pairs: Array<[string, string]>) =>
  pairs.map(([value, label]) => ({ value, label: L(label) }));

const tourHeroFields = [
  {
    key: "destination",
    enabled: true,
    sortOrder: 10,
    label: L("Destination"),
    options: destinations.map((d) => ({ value: d, label: L(d) })),
  },
  { key: "date", enabled: true, sortOrder: 20, label: L("Date") },
  {
    key: "duration",
    enabled: true,
    sortOrder: 30,
    label: L("Duration"),
    options: opt(durations),
  },
  {
    key: "type",
    enabled: true,
    sortOrder: 40,
    label: L("Tour type"),
    options: opt(types),
  },
  { key: "guests", enabled: true, sortOrder: 50, label: L("Guests") },
];

const tourResultsFilters = [
  { key: "nameSearch", enabled: true, sortOrder: 10, label: L("Search by name") },
  { key: "price", enabled: true, sortOrder: 20, label: L("Price range") },
  { key: "ratings", enabled: true, sortOrder: 30, label: L("Star rating") },
  { key: "durations", enabled: true, sortOrder: 40, label: L("Duration") },
  {
    key: "inclusions",
    enabled: true,
    sortOrder: 50,
    label: L("Inclusions"),
    options: inclusions.map((v) => ({ value: v, label: L(v) })),
  },
  {
    key: "exclusions",
    enabled: true,
    sortOrder: 60,
    label: L("Exclusions"),
    options: exclusions.map((v) => ({ value: v, label: L(v) })),
  },
];

const packageHeroFields = tourHeroFields.map((f) =>
  f.key === "type" ? { ...f, label: L("Package type") } : { ...f },
);

const emptyService = { heroFields: [] as unknown[], resultsFilters: [] as unknown[] };

const services: Record<string, unknown> = {};
for (const [id] of tabs) {
  if (id === "tours") {
    services[id] = {
      heroFields: tourHeroFields,
      resultsFilters: tourResultsFilters,
    };
  } else if (id === "packages") {
    services[id] = {
      heroFields: packageHeroFields,
      resultsFilters: tourResultsFilters,
    };
  } else {
    services[id] = emptyService;
  }
}

const config = {
  version: 1,
  hero: {
    defaultTab: "tours",
    showAiTripPlanner: true,
    tabs: tabs.map(([id, label, icon], i) => ({
      id,
      enabled: true,
      label: L(label),
      icon,
      sortOrder: (i + 1) * 10,
    })),
  },
  services,
};

const out = join(process.cwd(), "scripts", "search-filter-default-config.json");
writeFileSync(out, JSON.stringify(config), "utf8");
console.log(`wrote ${out} bytes=${JSON.stringify(config).length}`);
