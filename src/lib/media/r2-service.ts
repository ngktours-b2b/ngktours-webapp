import "server-only";

import {
  DeleteObjectCommand,
  DeleteObjectsCommand,
  GetObjectCommand,
  HeadBucketCommand,
  HeadObjectCommand,
  PutObjectCommand,
  type HeadObjectCommandOutput,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { buildPublicMediaUrl } from "@/lib/media/media-url";
import { getConfiguredR2 } from "@/lib/media/r2-client";
import { assertSafeObjectKey } from "@/lib/media/object-keys";

export const R2_PRESIGN_EXPIRES_SECONDS = 300;

export type R2ServiceError = {
  ok: false;
  code: string;
  message: string;
};

function fail(code: string, message: string): R2ServiceError {
  return { ok: false, code, message };
}

export async function testR2Connection(): Promise<
  | {
      ok: true;
      bucketName: string;
      endpoint: string;
      publicUrl: string;
      message: string;
    }
  | R2ServiceError
> {
  const configured = getConfiguredR2();
  if (!configured.ok) {
    return fail(
      "missing_config",
      `R2 is not fully configured. Missing: ${configured.missing.join(", ")}.`,
    );
  }

  const { client, config } = configured;

  try {
    await client.send(new HeadBucketCommand({ Bucket: config.bucketName }));
  } catch (error) {
    const detail =
      error instanceof Error ? error.message : "Unable to reach the R2 bucket.";
    return fail(
      "bucket_unreachable",
      `Could not access bucket "${config.bucketName}". ${detail}`,
    );
  }

  let publicDomainOk = false;
  try {
    const response = await fetch(config.publicUrl, {
      method: "HEAD",
      redirect: "follow",
      signal: AbortSignal.timeout(8000),
    });
    // Any HTTP response (including 404) proves DNS/TLS reachability of the media domain.
    publicDomainOk = response.status > 0;
  } catch {
    publicDomainOk = false;
  }

  return {
    ok: true,
    bucketName: config.bucketName,
    endpoint: config.endpoint,
    publicUrl: config.publicUrl,
    message: publicDomainOk
      ? "Connected to R2 bucket and public media domain is reachable."
      : "Connected to R2 bucket. Public media domain could not be verified via HEAD request (DNS/CORS/custom domain may still need Cloudflare setup).",
  };
}

export async function createPresignedUploadUrl(options: {
  objectKey: string;
  mimeType: string;
  fileSize: number;
  expiresInSeconds?: number;
}): Promise<
  | {
      ok: true;
      uploadUrl: string;
      objectKey: string;
      bucketName: string;
      publicUrl: string;
      expiresInSeconds: number;
      requiredHeaders: Record<string, string>;
    }
  | R2ServiceError
> {
  if (!assertSafeObjectKey(options.objectKey)) {
    return fail("invalid_key", "The generated object key is not allowed.");
  }

  const configured = getConfiguredR2();
  if (!configured.ok) {
    return fail(
      "missing_config",
      `R2 is not fully configured. Missing: ${configured.missing.join(", ")}.`,
    );
  }

  const { client, config } = configured;
  const expiresIn = options.expiresInSeconds ?? R2_PRESIGN_EXPIRES_SECONDS;

  try {
    const command = new PutObjectCommand({
      Bucket: config.bucketName,
      Key: options.objectKey,
      ContentType: options.mimeType,
      ContentLength: options.fileSize,
      CacheControl: "public, max-age=31536000, immutable",
    });

    const uploadUrl = await getSignedUrl(client, command, { expiresIn });

    return {
      ok: true,
      uploadUrl,
      objectKey: options.objectKey,
      bucketName: config.bucketName,
      publicUrl: buildPublicMediaUrl(options.objectKey, config.publicUrl),
      expiresInSeconds: expiresIn,
      requiredHeaders: {
        "Content-Type": options.mimeType,
      },
    };
  } catch (error) {
    const detail =
      error instanceof Error ? error.message : "Failed to create a presigned upload URL.";
    return fail("presign_failed", detail);
  }
}

/**
 * Server-side PutObject for trusted CMS workflows (e.g. branding logo uploads).
 * Prefer browser → presigned URL for large gallery uploads; use this for small trusted files.
 */
export async function putR2Object(options: {
  objectKey: string;
  body: Uint8Array;
  mimeType: string;
}): Promise<
  | { ok: true; objectKey: string; bucketName: string; publicUrl: string }
  | R2ServiceError
> {
  if (!assertSafeObjectKey(options.objectKey)) {
    return fail("invalid_key", "The generated object key is not allowed.");
  }

  const configured = getConfiguredR2();
  if (!configured.ok) {
    return fail(
      "missing_config",
      `R2 is not fully configured. Missing: ${configured.missing.join(", ")}.`,
    );
  }

  const { client, config } = configured;

  try {
    await client.send(
      new PutObjectCommand({
        Bucket: config.bucketName,
        Key: options.objectKey,
        Body: options.body,
        ContentType: options.mimeType,
        ContentLength: options.body.byteLength,
        CacheControl: "public, max-age=31536000, immutable",
      }),
    );

    return {
      ok: true,
      objectKey: options.objectKey,
      bucketName: config.bucketName,
      publicUrl: buildPublicMediaUrl(options.objectKey, config.publicUrl),
    };
  } catch (error) {
    const detail =
      error instanceof Error ? error.message : "Failed to upload the object to R2.";
    return fail("put_failed", detail);
  }
}

export async function headR2Object(
  objectKey: string,
): Promise<
  | { ok: true; exists: true; metadata: HeadObjectCommandOutput; bucketName: string }
  | { ok: true; exists: false; bucketName: string }
  | R2ServiceError
> {
  if (!assertSafeObjectKey(objectKey)) {
    return fail("invalid_key", "Object key is not allowed.");
  }

  const configured = getConfiguredR2();
  if (!configured.ok) {
    return fail(
      "missing_config",
      `R2 is not fully configured. Missing: ${configured.missing.join(", ")}.`,
    );
  }

  try {
    const metadata = await configured.client.send(
      new HeadObjectCommand({
        Bucket: configured.config.bucketName,
        Key: objectKey,
      }),
    );
    return {
      ok: true,
      exists: true,
      metadata,
      bucketName: configured.config.bucketName,
    };
  } catch (error) {
    const name =
      error && typeof error === "object" && "name" in error
        ? String((error as { name?: string }).name)
        : "";
    const status =
      error && typeof error === "object" && "$metadata" in error
        ? (error as { $metadata?: { httpStatusCode?: number } }).$metadata
            ?.httpStatusCode
        : undefined;

    if (name === "NotFound" || name === "NoSuchKey" || status === 404) {
      return {
        ok: true,
        exists: false,
        bucketName: configured.config.bucketName,
      };
    }

    const detail =
      error instanceof Error ? error.message : "Failed to inspect the R2 object.";
    return fail("head_failed", detail);
  }
}

export async function objectExists(objectKey: string): Promise<boolean | R2ServiceError> {
  const result = await headR2Object(objectKey);
  if (!result.ok) return result;
  return result.exists;
}

/**
 * Reads the first `maxBytes` of an R2 object for magic-byte MIME verification.
 */
export async function readR2ObjectPrefix(
  objectKey: string,
  maxBytes = 512,
): Promise<{ ok: true; bytes: Uint8Array } | R2ServiceError> {
  if (!assertSafeObjectKey(objectKey)) {
    return fail("invalid_key", "Object key is not allowed.");
  }

  const configured = getConfiguredR2();
  if (!configured.ok) {
    return fail(
      "missing_config",
      `R2 is not fully configured. Missing: ${configured.missing.join(", ")}.`,
    );
  }

  try {
    const response = await configured.client.send(
      new GetObjectCommand({
        Bucket: configured.config.bucketName,
        Key: objectKey,
        Range: `bytes=0-${Math.max(0, maxBytes - 1)}`,
      }),
    );

    if (!response.Body) {
      return fail("empty_object", "Uploaded object has no readable body.");
    }

    const raw = await response.Body.transformToByteArray();
    return { ok: true, bytes: raw };
  } catch (error) {
    const detail =
      error instanceof Error ? error.message : "Failed to read the R2 object for MIME checks.";
    return fail("get_failed", detail);
  }
}

export async function deleteR2Object(
  objectKey: string,
): Promise<{ ok: true } | R2ServiceError> {
  if (!assertSafeObjectKey(objectKey)) {
    return fail("invalid_key", "Object key is not allowed.");
  }

  const configured = getConfiguredR2();
  if (!configured.ok) {
    return fail(
      "missing_config",
      `R2 is not fully configured. Missing: ${configured.missing.join(", ")}.`,
    );
  }

  try {
    await configured.client.send(
      new DeleteObjectCommand({
        Bucket: configured.config.bucketName,
        Key: objectKey,
      }),
    );
    return { ok: true };
  } catch (error) {
    const detail =
      error instanceof Error ? error.message : "Failed to delete the R2 object.";
    return fail("delete_failed", detail);
  }
}

export async function deleteR2Objects(
  objectKeys: string[],
): Promise<{ ok: true; deleted: string[]; failed: string[] } | R2ServiceError> {
  const uniqueKeys = [...new Set(objectKeys)].filter(assertSafeObjectKey);
  if (uniqueKeys.length === 0) {
    return { ok: true, deleted: [], failed: [] };
  }

  const configured = getConfiguredR2();
  if (!configured.ok) {
    return fail(
      "missing_config",
      `R2 is not fully configured. Missing: ${configured.missing.join(", ")}.`,
    );
  }

  try {
    const response = await configured.client.send(
      new DeleteObjectsCommand({
        Bucket: configured.config.bucketName,
        Delete: {
          Objects: uniqueKeys.map((Key) => ({ Key })),
          Quiet: false,
        },
      }),
    );

    const deleted = (response.Deleted ?? [])
      .map((item) => item.Key)
      .filter((key): key is string => Boolean(key));
    const failed = (response.Errors ?? [])
      .map((item) => item.Key)
      .filter((key): key is string => Boolean(key));

    return { ok: true, deleted, failed };
  } catch (error) {
    const detail =
      error instanceof Error ? error.message : "Failed to delete R2 objects.";
    return fail("batch_delete_failed", detail);
  }
}

export function getPublicMediaUrlForKey(objectKey: string): string | null {
  const configured = getConfiguredR2();
  if (!configured.ok) return null;
  if (!assertSafeObjectKey(objectKey)) return null;
  return buildPublicMediaUrl(objectKey, configured.config.publicUrl);
}
