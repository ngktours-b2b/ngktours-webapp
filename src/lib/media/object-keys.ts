import type { MediaCategory, MediaRole } from "@/types/media";

const SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function toKebabSlug(raw: string, maxLength = 80): string {
  const slug = raw
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/-{2,}/g, "-")
    .slice(0, maxLength)
    .replace(/-+$/g, "");

  return slug || "asset";
}

export function isValidSlug(value: string | null | undefined): boolean {
  if (!value) return false;
  return SLUG_REGEX.test(value) && value.length <= 80;
}

function extensionFromFilename(filename: string, mimeType: string): string {
  const fromName = filename.includes(".")
    ? filename.split(".").pop()?.toLowerCase().replace(/[^a-z0-9]/g, "")
    : "";
  if (fromName && fromName.length <= 8) return fromName;

  switch (mimeType) {
    case "image/jpeg":
      return "jpg";
    case "image/png":
      return "png";
    case "image/webp":
      return "webp";
    case "image/gif":
      return "gif";
    case "image/svg+xml":
      return "svg";
    case "image/x-icon":
    case "image/vnd.microsoft.icon":
      return "ico";
    default:
      return "bin";
  }
}

function roleFilename(role: MediaRole, ext: string, sequence?: number): string {
  const suffix =
    typeof sequence === "number" && Number.isFinite(sequence)
      ? `-${String(Math.max(1, Math.floor(sequence))).padStart(2, "0")}`
      : "";

  switch (role) {
    case "cover":
      return `cover${suffix}.${ext}`;
    case "hero":
      return `hero${suffix}.${ext}`;
    case "vehicle":
      return `vehicle${suffix}.${ext}`;
    case "thumbnail":
      return `thumb${suffix}.${ext}`;
    case "logo":
      return `logo${suffix}.${ext}`;
    case "banner":
      return `banner${suffix}.${ext}`;
    case "icon":
      return `icon${suffix}.${ext}`;
    case "favicon":
      return `favicon${suffix}.${ext}`;
    case "mark":
      return `mark${suffix}.${ext}`;
    case "gallery":
      return `gallery${suffix || "-01"}.${ext}`;
    default:
      return `asset${suffix || `-${crypto.randomUUID().slice(0, 8)}`}.${ext}`;
  }
}

export type ObjectKeyInput = {
  category: MediaCategory;
  destinationSlug?: string | null;
  contentSlug?: string | null;
  mediaRole: MediaRole;
  originalFilename: string;
  mimeType: string;
  sequence?: number;
  uniqueToken?: string;
};

/**
 * Builds hierarchical R2 object keys per project architecture conventions.
 * Branding and banners may omit destination/content; catalog categories require them.
 */
export function buildMediaObjectKey(input: ObjectKeyInput): string {
  const category = input.category;
  const role = input.mediaRole;
  const ext = extensionFromFilename(input.originalFilename, input.mimeType);
  const token = toKebabSlug(input.uniqueToken ?? crypto.randomUUID().slice(0, 10), 16);
  const filename = roleFilename(role, ext, input.sequence);

  if (category === "branding") {
    const folder =
      role === "logo" || role === "mark" || role === "favicon" || role === "icon"
        ? role === "icon" || role === "favicon" || role === "mark"
          ? "icons"
          : "logos"
        : role === "banner"
          ? "banners"
          : "logos";
    const safeName = `${toKebabSlug(filename.replace(/\.[^.]+$/, ""))}-${token}.${ext}`;
    return `branding/${folder}/${safeName}`;
  }

  if (category === "banners") {
    const scope = toKebabSlug(input.contentSlug ?? "homepage");
    const safeName = `${toKebabSlug(filename.replace(/\.[^.]+$/, ""))}-${token}.${ext}`;
    return `cms/banners/${scope}/${safeName}`;
  }

  if (category === "other") {
    const scope = toKebabSlug(input.contentSlug ?? "general");
    const safeName = `${toKebabSlug(filename.replace(/\.[^.]+$/, ""))}-${token}.${ext}`;
    return `cms/other/${scope}/${safeName}`;
  }

  const destination = toKebabSlug(input.destinationSlug ?? "general");
  const content = toKebabSlug(input.contentSlug ?? "unassigned");

  if (category === "destinations") {
    const destFolder = role === "gallery" ? "gallery" : "";
    const safeName =
      role === "hero"
        ? `hero-${token}.${ext}`
        : `${toKebabSlug(filename.replace(/\.[^.]+$/, ""))}-${token}.${ext}`;
    return destFolder
      ? `cms/destinations/${destination}/${destFolder}/${safeName}`
      : `cms/destinations/${destination}/${safeName}`;
  }

  const categoryFolder =
    category === "tours"
      ? "tours"
      : category === "hotels"
        ? "hotels"
        : category === "transfers"
          ? "transfers"
          : "packages";

  if (role === "gallery" || role === "thumbnail") {
    const sub = role === "thumbnail" ? "thumbnails" : "gallery";
    const safeName = `${toKebabSlug(filename.replace(/\.[^.]+$/, ""))}-${token}.${ext}`;
    return `cms/${categoryFolder}/${destination}/${content}/${sub}/${safeName}`;
  }

  if (category === "hotels" && role === "other") {
    const safeName = `${toKebabSlug(filename.replace(/\.[^.]+$/, ""))}-${token}.${ext}`;
    return `cms/${categoryFolder}/${destination}/${content}/rooms/${safeName}`;
  }

  const safeName =
    role === "cover" || role === "vehicle" || role === "hero"
      ? `${role}-${token}.${ext}`
      : `${toKebabSlug(filename.replace(/\.[^.]+$/, ""))}-${token}.${ext}`;

  return `cms/${categoryFolder}/${destination}/${content}/${safeName}`;
}

export function assertSafeObjectKey(objectKey: string): boolean {
  if (!objectKey || objectKey.length > 500) return false;
  if (objectKey.includes("..") || objectKey.startsWith("/") || objectKey.includes("\\")) {
    return false;
  }
  if (!/^[a-z0-9][a-z0-9./_-]*$/i.test(objectKey)) return false;
  return (
    objectKey.startsWith("branding/") ||
    objectKey.startsWith("cms/")
  );
}
