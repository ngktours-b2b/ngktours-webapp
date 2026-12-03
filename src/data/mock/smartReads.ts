export type SmartRead = {
  id: string;
  title: string;
  excerpt: string;
  category: string;
  image: string;
  date: string;
  readMinutes: number;
};

export const smartReads: SmartRead[] = [
  {
    id: "sustainable-travel",
    title: "Sustainable Travel: How to Reduce Your Carbon Footprint",
    excerpt:
      "Travel broadens minds and connects cultures, but it also carries an environmental cost. The good news is that with thoughtful choices, you can…",
    category: "Travel Tips",
    image: "/featured/blogs/blog-001.jpg",
    date: "Feb 17, 2026",
    readMinutes: 1,
  },
  {
    id: "food-istanbul",
    title: "A Food Lover Guide to Istanbul",
    excerpt:
      "Istanbul is where East meets West - and nowhere is this more delicious than in its food. From dawn-to-dusk street snacks to elaborate Ottoman-era…",
    category: "Food & Dining",
    image: "/featured/blogs/blog-002.jpg",
    date: "Feb 7, 2026",
    readMinutes: 2,
  },
  {
    id: "hiking-trails",
    title: "The Most Stunning Hiking Trails in the World",
    excerpt:
      "There is no better way to experience dramatic landscapes than on foot. These trails combine physical challenge with extraordinary scenery, cultural…",
    category: "Adventure Tours",
    image: "/featured/blogs/blog-003.jpg",
    date: "Jan 28, 2026",
    readMinutes: 1,
  },
  {
    id: "solo-trip",
    title: "How to Plan Your First Solo Trip",
    excerpt:
      "Solo travel is one of the most empowering experiences you can have. The freedom to go where you want, eat when you want, and change plans on a whim…",
    category: "Travel Tips",
    image: "/featured/blogs/blogs-094-67d6af243e.jpg",
    date: "Jan 18, 2026",
    readMinutes: 2,
  },
];
