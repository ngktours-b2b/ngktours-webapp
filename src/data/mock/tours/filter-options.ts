/** Filter label lists only — keep separate from priced catalog modules. */
export const FILTER_INCLUSIONS = [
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
] as const;

export const FILTER_EXCLUSIONS = [
  "Food and drinks",
  "Hotel pickup and drop-off",
  "Gratuities",
  "Personal expenses",
  "Travel insurance",
  "Alcoholic beverages",
] as const;
