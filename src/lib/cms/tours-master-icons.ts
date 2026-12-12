export type TourMasterIconOption = {
  name: string;
  label: string;
};

/**
 * Curated Material Symbols Outlined allowlist for Tours master data
 * (categories, types, themes, and service features).
 */
export const TOUR_MASTER_ICON_OPTIONS: readonly TourMasterIconOption[] = [
  { name: "category", label: "Category" },
  { name: "explore", label: "Explore" },
  { name: "tour", label: "Tour" },
  { name: "hiking", label: "Hiking / Adventure" },
  { name: "museum", label: "Museum / Cultural" },
  { name: "account_balance", label: "Heritage" },
  { name: "beach_access", label: "Beach & Relax" },
  { name: "location_city", label: "City" },
  { name: "pets", label: "Wildlife" },
  { name: "directions_boat", label: "Cruise / Boat" },
  { name: "landscape", label: "Desert / Safari" },
  { name: "restaurant", label: "Food & Dining" },
  { name: "lunch_dining", label: "Lunch" },
  { name: "dinner_dining", label: "Dinner" },
  { name: "no_meals", label: "No Meals" },
  { name: "local_bar", label: "Drinks / Bar" },
  { name: "today", label: "Day Trip" },
  { name: "date_range", label: "Multi-Day" },
  { name: "person", label: "Private / Guide" },
  { name: "groups", label: "Group / Shared" },
  { name: "record_voice_over", label: "Guided" },
  { name: "directions_walk", label: "Walking / Self-Guided" },
  { name: "confirmation_number", label: "Ticket / Entry" },
  { name: "family_restroom", label: "Family" },
  { name: "diamond", label: "Luxury" },
  { name: "favorite", label: "Romantic" },
  { name: "photo_camera", label: "Photography" },
  { name: "auto_awesome", label: "Highlights / Theme" },
  { name: "check_circle", label: "Included" },
  { name: "cancel", label: "Excluded" },
  { name: "airport_shuttle", label: "Transfer / Pickup" },
  { name: "hotel", label: "Hotel" },
  { name: "wifi", label: "WiFi" },
  { name: "ac_unit", label: "Air Conditioning" },
  { name: "local_parking", label: "Parking" },
  { name: "payments", label: "Gratuities / Fees" },
  { name: "shopping_bag", label: "Personal Expenses" },
  { name: "health_and_safety", label: "Insurance / Safety" },
  { name: "bolt", label: "Fast Track" },
  { name: "accessible", label: "Accessible" },
  { name: "headphones", label: "Audio Guide" },
  { name: "water_drop", label: "Water" },
  { name: "star", label: "Featured" },
  { name: "map", label: "Map / Route" },
  { name: "flight", label: "Flight" },
  { name: "directions_bus", label: "Bus / Coach" },
  { name: "schedule", label: "Schedule" },
] as const;

export const TOUR_MASTER_ICON_SET: ReadonlySet<string> = new Set(
  TOUR_MASTER_ICON_OPTIONS.map((item) => item.name),
);

export function isValidTourMasterIcon(icon: string): boolean {
  return TOUR_MASTER_ICON_SET.has(icon);
}
