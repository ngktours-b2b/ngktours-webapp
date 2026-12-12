import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { featuredTourCards } from "../src/data/mock/featuredTourCards";
import { featuredPackages } from "../src/data/mock/featuredPackages";
import {
  toPublicPackageCard,
  toPublicTourCards,
} from "../src/lib/catalog/public-cards";

const root = process.cwd();
const tours = toPublicTourCards(featuredTourCards);
const pkgs = featuredPackages.map(toPublicPackageCard);

const tourSrc = `import type { PublicFeaturedTourCard } from "@/lib/catalog/public-cards";

/** Price-free featured tour cards for unauthorized client bundles. */
export const publicFeaturedTourCards: PublicFeaturedTourCard[] = ${JSON.stringify(
  tours,
  null,
  2,
)};
`;

const pkgSrc = `import type { PublicFeaturedPackage } from "@/lib/catalog/public-cards";

/** Price-free featured packages for unauthorized client bundles. */
export const publicFeaturedPackages: PublicFeaturedPackage[] = ${JSON.stringify(
  pkgs,
  null,
  2,
)};
`;

writeFileSync(
  join(root, "src/data/mock/featuredTourCards.public.ts"),
  tourSrc,
  "utf8",
);
writeFileSync(
  join(root, "src/data/mock/featuredPackages.public.ts"),
  pkgSrc,
  "utf8",
);

console.log(`wrote public mocks: tours=${tours.length} packages=${pkgs.length}`);
