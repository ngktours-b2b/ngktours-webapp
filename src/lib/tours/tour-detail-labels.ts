import { DEFAULT_FALLBACK_LANGUAGE_CODE } from "@/types/locales";

export interface TourDetailLabels {
  home: string;
  tours: string;
  packages: string;
  aboutThisTour: string;
  tourOptions: string;
  tourVariantsAria: string;
  whatsIncluded: string;
  whatsExcluded: string;
  tourItinerary: string;
  openAll: string;
  closeAll: string;
  activitiesHeading: string;
  cancellationPolicy: string;
  reviewsLabel: string;
  daySingular: string;
  dayPlural: string;
  nightSingular: string;
  nightPlural: string;
}

const LABELS_BY_LOCALE: Record<string, TourDetailLabels> = {
  en: {
    home: "Home",
    tours: "Tours",
    packages: "Packages",
    aboutThisTour: "About this tour",
    tourOptions: "Tour Options",
    tourVariantsAria: "Tour variants",
    whatsIncluded: "What’s Included",
    whatsExcluded: "What’s Excluded",
    tourItinerary: "Tour Itinerary",
    openAll: "Open All",
    closeAll: "Close All",
    activitiesHeading: "Activities:",
    cancellationPolicy: "Cancellation policy",
    reviewsLabel: "reviews",
    daySingular: "day",
    dayPlural: "days",
    nightSingular: "night",
    nightPlural: "nights",
  },
  es: {
    home: "Inicio",
    tours: "Tours",
    packages: "Paquetes",
    aboutThisTour: "Acerca de este tour",
    tourOptions: "Opciones del tour",
    tourVariantsAria: "Variantes del tour",
    whatsIncluded: "Qué incluye",
    whatsExcluded: "Qué no incluye",
    tourItinerary: "Itinerario del tour",
    openAll: "Abrir todo",
    closeAll: "Cerrar todo",
    activitiesHeading: "Actividades:",
    cancellationPolicy: "Política de cancelación",
    reviewsLabel: "reseñas",
    daySingular: "día",
    dayPlural: "días",
    nightSingular: "noche",
    nightPlural: "noches",
  },
  ar: {
    home: "الرئيسية",
    tours: "الجولات",
    packages: "الباقات",
    aboutThisTour: "عن هذه الجولة",
    tourOptions: "خيارات الجولة",
    tourVariantsAria: "خيارات الجولة المتاحة",
    whatsIncluded: "ما يشمله العرض",
    whatsExcluded: "ما لا يشمله العرض",
    tourItinerary: "برنامج الجولة",
    openAll: "فتح الكل",
    closeAll: "إغلاق الكل",
    activitiesHeading: "الأنشطة:",
    cancellationPolicy: "سياسة الإلغاء",
    reviewsLabel: "تقييمات",
    daySingular: "يوم",
    dayPlural: "أيام",
    nightSingular: "ليلة",
    nightPlural: "ليالي",
  },
};

export function getTourDetailLabels(locale?: string | null): TourDetailLabels {
  const normalized = (locale ?? DEFAULT_FALLBACK_LANGUAGE_CODE)
    .trim()
    .toLowerCase();
  return LABELS_BY_LOCALE[normalized] ?? LABELS_BY_LOCALE.en;
}
