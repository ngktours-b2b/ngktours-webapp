import type { ProductKind, Tour } from "@/types/tours";

export function productBasePath(kind: ProductKind): "/tours" | "/packages" {
  return kind === "package" ? "/packages" : "/tours";
}

export function productDetailHref(product: Pick<Tour, "kind" | "slug">, query?: string): string {
  const base = `${productBasePath(product.kind)}/${product.slug}`;
  return query ? `${base}?${query}` : base;
}

export function productSearchHref(kind: ProductKind, qs?: string): string {
  const base = `${productBasePath(kind)}/search`;
  return qs ? `${base}?${qs}` : base;
}

export function productLabel(kind: ProductKind): "Tours" | "Packages" {
  return kind === "package" ? "Packages" : "Tours";
}
