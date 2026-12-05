import "@/styles/pages/home/hero.css";
import "@/styles/categories/flights/flight-card.css";
import "@/styles/categories/stays/stay-card.css";
import "@/styles/categories/tours/tour-poster.css";
import "@/styles/categories/tours/tour-card.css";
import "@/styles/categories/packages/package-card.css";
import "@/styles/categories/cars/car-specific.css";
import "@/styles/categories/esim/esim-card.css";
import "@/styles/categories/blog/blog-post.css";
import "@/styles/categories/blog/blog-feature.css";
import "@/styles/pages/home/mobile-apps.css";

import { HeroSection } from "@/components/home/HeroSection";
import { FeaturedEsim } from "@/components/home/FeaturedEsim";
import { FeaturedTourCards } from "@/components/home/FeaturedTourCards";
import { FeaturedPackages } from "@/components/home/FeaturedPackages";
import { FeaturedCars } from "@/components/home/FeaturedCars";
import { FeaturedFlights } from "@/components/home/FeaturedFlights";
import { FeaturedStays } from "@/components/home/FeaturedStays";
import { FeaturedUmrah } from "@/components/home/FeaturedUmrah";
import { FeaturedBlogs } from "@/components/home/FeaturedBlogs";
import { SmartReads } from "@/components/home/SmartReads";
import { MobileApps } from "@/components/home/MobileApps";

export default function HomePage() {
  return (
    <>
      <HeroSection />
      <FeaturedTourCards />
      <FeaturedPackages />
      <FeaturedCars />
      <FeaturedFlights />
      <FeaturedStays />
      <FeaturedUmrah />
      <FeaturedEsim />
      <FeaturedBlogs />
      <SmartReads />
      <MobileApps />
    </>
  );
}
