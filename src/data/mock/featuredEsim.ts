export type FeaturedEsim = {
  id: string;
  country: string;
  flag: string;
  plans: number;
  fromPrice: number;
  currency: string;
  signal: 3 | 4;
};

export const featuredEsim: FeaturedEsim[] = [
  { id: "1", country: "United Arab Emirates", flag: "🇦🇪", plans: 12, fromPrice: 4.5, currency: "USD", signal: 4 },
  { id: "2", country: "Saudi Arabia", flag: "🇸🇦", plans: 9, fromPrice: 5.0, currency: "USD", signal: 4 },
  { id: "3", country: "Turkey", flag: "🇹🇷", plans: 14, fromPrice: 3.9, currency: "USD", signal: 4 },
  { id: "4", country: "United Kingdom", flag: "🇬🇧", plans: 11, fromPrice: 4.2, currency: "USD", signal: 3 },
  { id: "5", country: "Thailand", flag: "🇹🇭", plans: 16, fromPrice: 3.5, currency: "USD", signal: 4 },
  { id: "6", country: "Egypt", flag: "🇪🇬", plans: 8, fromPrice: 4.0, currency: "USD", signal: 3 },
  { id: "7", country: "Malaysia", flag: "🇲🇾", plans: 10, fromPrice: 3.8, currency: "USD", signal: 4 },
  { id: "8", country: "France", flag: "🇫🇷", plans: 13, fromPrice: 4.8, currency: "USD", signal: 4 },
];
