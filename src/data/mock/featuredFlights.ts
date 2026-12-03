export type FeaturedFlight = {
  id: string;
  airline: string;
  flightNo: string;
  logo: string;
  fromCode: string;
  fromCity: string;
  toCode: string;
  toCity: string;
  departTime: string;
  arriveTime: string;
  duration: string;
  stops: number;
  cabin: string;
  price: number;
  currency: string;
};

export const featuredFlights: FeaturedFlight[] = [
  {
    id: "1",
    airline: "Emirates",
    flightNo: "EK201",
    logo: "/brand/sf-img-79.png",
    fromCode: "DXB",
    fromCity: "Dubai",
    toCode: "LHR",
    toCity: "London",
    departTime: "08:45",
    arriveTime: "13:20",
    duration: "7h 35m",
    stops: 0,
    cabin: "Economy",
    price: 520,
    currency: "USD",
  },
  {
    id: "2",
    airline: "Qatar Airways",
    flightNo: "QR100",
    logo: "/brand/sf-img-79.png",
    fromCode: "DOH",
    fromCity: "Doha",
    toCode: "JFK",
    toCity: "New York",
    departTime: "01:30",
    arriveTime: "08:15",
    duration: "13h 45m",
    stops: 0,
    cabin: "Business",
    price: 1890,
    currency: "USD",
  },
  {
    id: "3",
    airline: "Turkish Airlines",
    flightNo: "TK760",
    logo: "/brand/sf-img-79.png",
    fromCode: "IST",
    fromCity: "Istanbul",
    toCode: "BKK",
    toCity: "Bangkok",
    departTime: "16:10",
    arriveTime: "05:40",
    duration: "9h 30m",
    stops: 0,
    cabin: "Economy",
    price: 410,
    currency: "USD",
  },
  {
    id: "4",
    airline: "Etihad",
    flightNo: "EY11",
    logo: "/brand/sf-img-79.png",
    fromCode: "AUH",
    fromCity: "Abu Dhabi",
    toCode: "CDG",
    toCity: "Paris",
    departTime: "10:00",
    arriveTime: "15:25",
    duration: "7h 25m",
    stops: 0,
    cabin: "Premium Economy",
    price: 680,
    currency: "USD",
  },
];
