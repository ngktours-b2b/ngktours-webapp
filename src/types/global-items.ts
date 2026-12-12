/**
 * Centralized Global Items master-data types.
 * Initial category: Countries (`public.cms_global_countries`).
 */

export type PublicGlobalCountry = {
  id: string;
  /** ISO 3166-1 alpha-2 uppercase code (e.g. "AE", "PK", "IN", "GB"). */
  codeAlpha2: string;
  /** ISO 3166-1 alpha-3 uppercase code when available (e.g. "ARE", "PAK"). */
  codeAlpha3: string | null;
  /** Display name (e.g. "United Arab Emirates"). */
  name: string;
  /** Lowercase flag SVG key (e.g. "ae") resolved under `/flags/4x3/{key}.svg`. */
  flagAsset: string | null;
  sortOrder: number;
};

export type CmsGlobalCountry = PublicGlobalCountry & {
  isEnabled: boolean;
  createdAt: string;
  updatedAt: string;
  createdBy: string | null;
  updatedBy: string | null;
};

export type GlobalCountryUpsertInput = {
  id?: string | null;
  codeAlpha2: string;
  codeAlpha3?: string | null;
  name: string;
  flagAsset?: string | null;
  isEnabled: boolean;
  sortOrder: number;
};

export type GlobalCountriesLoadResult<T> = {
  countries: T[];
  migrationPending: boolean;
  error: string | null;
};
