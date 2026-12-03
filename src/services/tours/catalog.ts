import {
  filterTours,
  findTourBySlugOrId as findTourSync,
  listDestinations,
  listFeaturedTours,
  listTourDepartures,
  listTours,
} from "@/lib/tours/catalog-query";
import type { Destination, Tour, TourDeparture, TourSearchParams } from "@/types/tours";

export function findTourBySlugOrId(slugOrId: string): Tour | undefined {
  return findTourSync(slugOrId);
}

export async function getDestinations(): Promise<Destination[]> {
  return listDestinations();
}

export async function getTours(): Promise<Tour[]> {
  return listTours();
}

export async function getFeaturedTours(): Promise<Tour[]> {
  return listFeaturedTours();
}

export async function getTourBySlug(slugOrId: string): Promise<Tour | null> {
  return findTourSync(slugOrId) ?? null;
}

export async function getTourDepartures(tourId: string): Promise<TourDeparture[]> {
  return listTourDepartures(tourId);
}

export async function searchTours(params: TourSearchParams = {}): Promise<Tour[]> {
  return filterTours(params);
}
