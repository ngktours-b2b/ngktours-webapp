/** One-off helper to print seed JSON for SQL (run: node scripts/emit-cms-pages-seed-json.mjs) */

const home = [
  { id: "00000000-0000-4000-8000-000000000001", templateKey: "hero_banner", enabled: true, settings: { title: "Discover the World with NGK Travel", subtitle: "Tours, packages, stays, and more — curated for travellers and agents.", ctaText: "Explore Destinations", ctaHref: "/destinations" } },
  { id: "00000000-0000-4000-8000-000000000002", templateKey: "tour_cards", enabled: true, settings: { title: "Featured Tours", subtitle: "", limit: 8, layout: "slider", columns: 3, destinationSlug: "", sortBy: "popular", viewAllHref: "/tours/search" } },
  { id: "00000000-0000-4000-8000-000000000003", templateKey: "package_cards", enabled: true, settings: { title: "Featured Packages", subtitle: "", limit: 8, layout: "slider", columns: 3, destinationSlug: "", sortBy: "popular", viewAllHref: "/packages/search" } },
  { id: "00000000-0000-4000-8000-000000000004", templateKey: "car_cards", enabled: true, settings: { title: "Featured Cars / Transfers" } },
  { id: "00000000-0000-4000-8000-000000000005", templateKey: "flight_cards", enabled: true, settings: { title: "Featured Flights" } },
  { id: "00000000-0000-4000-8000-000000000006", templateKey: "stay_cards", enabled: true, settings: { title: "Featured Stays" } },
  { id: "00000000-0000-4000-8000-000000000007", templateKey: "umrah_cards", enabled: true, settings: { title: "Featured Umrah Packages" } },
  { id: "00000000-0000-4000-8000-000000000008", templateKey: "esim_cards", enabled: true, settings: { title: "eSIM" } },
  { id: "00000000-0000-4000-8000-000000000009", templateKey: "blog_cards", enabled: true, settings: { title: "Travel Blog" } },
  { id: "00000000-0000-4000-8000-00000000000a", templateKey: "smart_reads", enabled: true, settings: { title: "Smart Reads Before You Go" } },
  { id: "00000000-0000-4000-8000-00000000000b", templateKey: "mobile_apps", enabled: true, settings: { title: "Get the NGK App" } },
];

const allDest = [
  { id: "10000000-0000-4000-8000-000000000001", templateKey: "hero_banner", enabled: true, settings: { title: "Explore Destinations", subtitle: "Find places to visit with NGK Tours.", ctaText: "Browse Tours", ctaHref: "/tours" } },
  { id: "10000000-0000-4000-8000-000000000002", templateKey: "destination_cards", enabled: true, settings: { title: "All Destinations", subtitle: "Active destinations from the CMS catalogue.", limit: 24, layout: "grid", columns: 3, destinationIds: [] } },
];

const detail = [
  { id: "20000000-0000-4000-8000-000000000001", templateKey: "hero_banner", enabled: true, settings: { title: "", subtitle: "Discover tours and packages for this destination.", ctaText: "View Tours", ctaHref: "/tours/search", useDestinationNameAsTitle: true } },
  { id: "20000000-0000-4000-8000-000000000002", templateKey: "tour_cards", enabled: true, settings: { title: "Tours", subtitle: "", limit: 8, layout: "slider", columns: 3, destinationSlug: "", usePageDestination: true, sortBy: "popular", viewAllHref: "/tours/search" } },
  { id: "20000000-0000-4000-8000-000000000003", templateKey: "package_cards", enabled: true, settings: { title: "Packages", subtitle: "", limit: 8, layout: "slider", columns: 3, destinationSlug: "", usePageDestination: true, sortBy: "popular", viewAllHref: "/packages/search" } },
];

for (const [name, value] of [
  ["home", home],
  ["all-destinations", allDest],
  ["destination-detail", detail],
]) {
  console.log(`-- ${name}`);
  console.log(JSON.stringify(value));
  console.log("");
}
