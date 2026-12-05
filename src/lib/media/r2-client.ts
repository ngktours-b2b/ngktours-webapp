import "server-only";

import { S3Client } from "@aws-sdk/client-s3";
import { getR2RuntimeConfig, type R2RuntimeConfig } from "@/lib/media/r2-config";

let cachedClient: { endpoint: string; client: S3Client } | null = null;

export function getConfiguredR2():
  | { ok: true; config: R2RuntimeConfig; client: S3Client }
  | { ok: false; missing: string[] } {
  const resolved = getR2RuntimeConfig();
  if (!resolved.ok) {
    return resolved;
  }

  const { config } = resolved;
  if (!cachedClient || cachedClient.endpoint !== config.endpoint) {
    cachedClient = {
      endpoint: config.endpoint,
      client: new S3Client({
        region: "auto",
        endpoint: config.endpoint,
        credentials: {
          accessKeyId: config.accessKeyId,
          secretAccessKey: config.secretAccessKey,
        },
        forcePathStyle: true,
      }),
    };
  }

  return { ok: true, config, client: cachedClient.client };
}
