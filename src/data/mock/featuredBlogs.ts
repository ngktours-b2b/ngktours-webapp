export type FeaturedBlog = {
  id: string;
  title: string;
  excerpt: string;
  category: string;
  image: string;
  readMinutes: number;
  date: string;
};

export const featuredBlogs: FeaturedBlog[] = [
  {
    id: "1",
    title: "10 Hidden Gems in Dubai You Must Visit",
    excerpt: "Skip the usual tourist trail and discover quieter corners of the city.",
    category: "Travel Tips",
    image: "/featured/blogs/blog-001.jpg",
    readMinutes: 6,
    date: "Oct 12, 2025",
  },
  {
    id: "2",
    title: "How to Book Flights Like a Pro",
    excerpt: "Timing, flexible airports, and cabin tricks that save real money.",
    category: "Flights",
    image: "/featured/blogs/blog-002.jpg",
    readMinutes: 8,
    date: "Oct 5, 2025",
  },
  {
    id: "3",
    title: "Umrah Packing Checklist for First-Timers",
    excerpt: "Everything you need for a comfortable and focused journey.",
    category: "Umrah",
    image: "/featured/blogs/blog-003.jpg",
    readMinutes: 5,
    date: "Sep 28, 2025",
  },
  {
    id: "4",
    title: "Best eSIM Destinations for 2026",
    excerpt: "Stay connected the moment you land — without roaming fees.",
    category: "eSIM",
    image: "/featured/tours/tours-067-65f6c77f3c.jpg",
    readMinutes: 4,
    date: "Sep 20, 2025",
  },
];
