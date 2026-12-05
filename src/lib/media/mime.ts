import {
  DEFAULT_ALLOWED_MEDIA_MIME_TYPES,
  type MediaKind,
} from "@/types/media";

const MIME_TO_KIND: Record<string, MediaKind> = {
  "image/jpeg": "image",
  "image/png": "image",
  "image/webp": "image",
  "image/gif": "image",
  "image/svg+xml": "image",
  "image/x-icon": "image",
  "image/vnd.microsoft.icon": "image",
};

export function mediaKindFromMime(mimeType: string): MediaKind {
  return MIME_TO_KIND[mimeType] ?? "other";
}

export function isAllowedMimeType(
  mimeType: string,
  allowed: readonly string[] = DEFAULT_ALLOWED_MEDIA_MIME_TYPES,
): boolean {
  return allowed.includes(mimeType);
}

/**
 * Lightweight magic-byte / signature checks for common image formats.
 * SVG is validated as UTF-8 XML containing an <svg root (not a full XML parser).
 */
export function detectMimeFromBytes(bytes: Uint8Array): string | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return "image/png";
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return "image/webp";
  }
  if (
    bytes.length >= 6 &&
    bytes[0] === 0x47 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x38 &&
    (bytes[4] === 0x37 || bytes[4] === 0x39) &&
    bytes[5] === 0x61
  ) {
    return "image/gif";
  }
  if (
    bytes.length >= 4 &&
    bytes[0] === 0x00 &&
    bytes[1] === 0x00 &&
    bytes[2] === 0x01 &&
    bytes[3] === 0x00
  ) {
    return "image/x-icon";
  }

  const head = new TextDecoder("utf-8", { fatal: false })
    .decode(bytes.slice(0, Math.min(bytes.length, 512)))
    .trimStart()
    .toLowerCase();
  if (head.startsWith("<?xml") || head.startsWith("<svg")) {
    if (head.includes("<svg")) return "image/svg+xml";
  }

  return null;
}

export function mimeMatchesDeclared(
  declaredMime: string,
  detectedMime: string | null,
): boolean {
  if (!detectedMime) return false;
  if (declaredMime === detectedMime) return true;
  if (
    (declaredMime === "image/x-icon" || declaredMime === "image/vnd.microsoft.icon") &&
    (detectedMime === "image/x-icon" || detectedMime === "image/vnd.microsoft.icon")
  ) {
    return true;
  }
  return false;
}
