"use client";

import { createContext, useContext, type ReactNode } from "react";
import type { PublicGlobalCountry } from "@/types/global-items";

const EMPTY_COUNTRIES: PublicGlobalCountry[] = [];

const GlobalCountriesContext = createContext<PublicGlobalCountry[]>(EMPTY_COUNTRIES);

export function GlobalCountriesProvider({
  countries,
  children,
}: {
  countries: PublicGlobalCountry[];
  children: ReactNode;
}) {
  return (
    <GlobalCountriesContext.Provider value={countries}>
      {children}
    </GlobalCountriesContext.Provider>
  );
}

export function useGlobalCountries(): PublicGlobalCountry[] {
  return useContext(GlobalCountriesContext);
}
