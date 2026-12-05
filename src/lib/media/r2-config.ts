import "server-only";

export type R2RuntimeConfig = {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucketName: string;
  publicUrl: string;
  endpoint: string;
};

function trimEnv(name: string): string {
  return process.env[name]?.trim() ?? "";
}

function normalizePublicUrl(raw: string): string {
  return raw.replace(/\/+$/, "");
}

function deriveEndpoint(accountId: string, explicitEndpoint: string): string {
  if (explicitEndpoint) {
    return explicitEndpoint.replace(/\/+$/, "");
  }
  if (!accountId) return "";
  return `https://${accountId}.r2.cloudflarestorage.com`;
}

/**
 * Reads server-only R2 environment configuration.
 * Never expose this object to Client Components or NEXT_PUBLIC_* vars.
 */
export function getR2RuntimeConfig():
  | { ok: true; config: R2RuntimeConfig }
  | { ok: false; missing: string[] } {
  const accountId = trimEnv("R2_ACCOUNT_ID");
  const accessKeyId = trimEnv("R2_ACCESS_KEY_ID");
  const secretAccessKey = trimEnv("R2_SECRET_ACCESS_KEY");
  const bucketName = trimEnv("R2_BUCKET_NAME") || "ngk-media";
  const publicUrl = normalizePublicUrl(trimEnv("R2_PUBLIC_URL"));
  const endpoint = deriveEndpoint(accountId, trimEnv("R2_ENDPOINT"));

  const missing: string[] = [];
  if (!accountId) missing.push("R2_ACCOUNT_ID");
  if (!accessKeyId) missing.push("R2_ACCESS_KEY_ID");
  if (!secretAccessKey) missing.push("R2_SECRET_ACCESS_KEY");
  if (!bucketName) missing.push("R2_BUCKET_NAME");
  if (!publicUrl) missing.push("R2_PUBLIC_URL");
  if (!endpoint) missing.push("R2_ENDPOINT");

  if (missing.length > 0) {
    return { ok: false, missing };
  }

  return {
    ok: true,
    config: {
      accountId,
      accessKeyId,
      secretAccessKey,
      bucketName,
      publicUrl,
      endpoint,
    },
  };
}

export function maskAccessKeyId(accessKeyId: string | null | undefined): string | null {
  if (!accessKeyId) return null;
  if (accessKeyId.length <= 8) return "••••••••";
  return `${accessKeyId.slice(0, 4)}••••${accessKeyId.slice(-4)}`;
}

export function getR2PublicUrlBase(): string | null {
  const publicUrl = normalizePublicUrl(trimEnv("R2_PUBLIC_URL"));
  return publicUrl || null;
}
