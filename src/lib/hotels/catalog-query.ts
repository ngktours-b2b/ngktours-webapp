import { discountedHotelPrice, hotelsCatalog } from "@/data/mock/hotels";
import type { Hotel, HotelSearchParams } from "@/types/hotels";

export function findHotelBySlugOrId(slugOrId: string): Hotel | null {
  const key = slugOrId.toLowerCase();
  return (
    hotelsCatalog.find(
      (h) =>
        h.slug.toLowerCase() === key ||
        h.id.toLowerCase() === key ||
        h.aliases?.some((a) => a.toLowerCase() === key),
    ) ?? null
  );
}

export function filterHotels(params: HotelSearchParams): Hotel[] {
  let list = [...hotelsCatalog];

  if (params.destination) {
    const q = params.destination.toLowerCase();
    list = list.filter(
      (h) =>
        h.city.toLowerCase().includes(q) ||
        h.location.toLowerCase().includes(q) ||
        h.title.toLowerCase().includes(q),
    );
  }

  if (params.name) {
    const q = params.name.toLowerCase();
    list = list.filter((h) => h.title.toLowerCase().includes(q));
  }

  if (params.types?.length) {
    list = list.filter((h) => params.types!.includes(h.accommodationType));
  }

  if (params.stars?.length) {
    list = list.filter((h) => params.stars!.includes(h.stars));
  }

  if (params.amenities?.length) {
    list = list.filter((h) => params.amenities!.every((a) => h.amenities.includes(a)));
  }

  if (params.minPrice != null) {
    list = list.filter((h) => discountedHotelPrice(h) >= params.minPrice!);
  }
  if (params.maxPrice != null) {
    list = list.filter((h) => discountedHotelPrice(h) <= params.maxPrice!);
  }

  switch (params.sort) {
    case "price_asc":
      list.sort((a, b) => discountedHotelPrice(a) - discountedHotelPrice(b));
      break;
    case "price_desc":
      list.sort((a, b) => discountedHotelPrice(b) - discountedHotelPrice(a));
      break;
    case "rating_desc":
      list.sort((a, b) => b.score - a.score);
      break;
    case "stars_desc":
      list.sort((a, b) => b.stars - a.stars);
      break;
    default:
      list.sort((a, b) => Number(b.featured) - Number(a.featured) || b.score - a.score);
  }

  return list;
}
