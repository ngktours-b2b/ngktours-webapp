export const productLinks = [
  { href: "/tours", label: "Tours", icon: "explore" },
  { href: "/packages", label: "Packages", icon: "package_2" },
  { href: "/visa", label: "Visa", icon: "card_membership" },
  { href: "/flights", label: "Flights", icon: "flight_takeoff" },
  { href: "/umrah", label: "Umrah", icon: "mosque" },
  { href: "/esim", label: "eSIM", icon: "sim_card" },
  { href: "/ferries", label: "Ferries", icon: "directions_boat" },
  { href: "/bus", label: "Bus", icon: "directions_bus" },
  { href: "/cars", label: "Cars", icon: "directions_car" },
  { href: "/transfers", label: "Transfers", icon: "airport_shuttle" },
  { href: "/cruises", label: "Cruises", icon: "directions_boat" },
  { href: "/rail", label: "Rail", icon: "train" },
  { href: "/NGK-hotels", label: "NGK Hotels", icon: "apartment" },
] as const;

export const currencies = [
  { code: "USD", label: "US Dollar", symbol: "$" },
  { code: "EUR", label: "Euro", symbol: "€" },
  { code: "GBP", label: "British Pound", symbol: "£" },
  { code: "AED", label: "UAE Dirham", symbol: "د.إ" },
  { code: "SAR", label: "Saudi Riyal", symbol: "﷼" },
] as const;

export const languages = [
  { code: "en", label: "English" },
  { code: "ar", label: "Arabic" },
  { code: "fr", label: "French" },
  { code: "es", label: "Spanish" },
  { code: "de", label: "German" },
] as const;

export const footerMenus = [
  {
    title: "Company",
    links: [
      { href: "/about", label: "About Us" },
      { href: "/careers", label: "Careers" },
      { href: "/blog", label: "Blog" },
      { href: "/press", label: "Press" },
    ],
  },
  {
    title: "Support",
    links: [
      { href: "/help", label: "Help Center" },
      { href: "/contact", label: "Contact Us" },
      { href: "/faq", label: "FAQs" },
      { href: "/find-booking", label: "Find Booking" },
    ],
  },
  {
    title: "Legal",
    links: [
      { href: "/terms", label: "Terms of Service" },
      { href: "/privacy", label: "Privacy Policy" },
      { href: "/cookies", label: "Cookie Policy" },
      { href: "/refund", label: "Refund Policy" },
    ],
  },
] as const;

export type SearchTabId =
  | "flights"
  | "stays"
  | "tours"
  | "packages"
  | "cars"
  | "cruises"
  | "bus"
  | "ferries"
  | "rail";

export const searchTabs: { id: SearchTabId; label: string; icon: string }[] = [
  { id: "flights", label: "Flights", icon: "flight_takeoff" },
  { id: "stays", label: "Stays", icon: "apartment" },
  { id: "tours", label: "Tours", icon: "explore" },
  { id: "packages", label: "Packages", icon: "package_2" },
  { id: "cars", label: "Cars", icon: "directions_car" },
  { id: "cruises", label: "Cruises", icon: "directions_boat" },
  { id: "bus", label: "Bus", icon: "directions_bus" },
  { id: "ferries", label: "Ferries", icon: "directions_boat" },
  { id: "rail", label: "Rail", icon: "train" },
];
