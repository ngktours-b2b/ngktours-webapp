/**
 * Centralized public media URL helpers.
 * Object keys are canonical; callers should pass the configured public domain base.
 * Do not hardcode media hostnames in components.
 */
export function buildPublicMediaUrl(objectKey: string, publicUrlBase: string): string {
  const key = objectKey.replace(/^\/+/, "");
  const base = publicUrlBase.replace(/\/+$/, "");
  if (!base) {
    return `/${key}`;
  }
  return `${base}/${key}`;
}

export function extractObjectKeyFromPublicUrl(
  urlOrPath: string,
  publicUrlBase?: string | null,
): string | null {
  const raw = urlOrPath.trim();
  if (!raw) return null;

  const base = (publicUrlBase ?? "").replace(/\/+$/, "");
  if (base && raw.startsWith(`${base}/`)) {
    return raw.slice(base.length + 1);
  }

  try {
    const parsed = new URL(raw);
    return parsed.pathname.replace(/^\/+/, "") || null;
  } catch {
    if (raw.startsWith("/")) {
      return raw.replace(/^\/+/, "") || null;
    }
    if (!raw.includes("://")) {
      return raw.replace(/^\/+/, "") || null;
    }
    return null;
  }
}
