import { AwsClient } from "aws4fetch";
import { UPLOAD_URL_TTL_SECONDS } from "@/lib/image-limits";
import {
  PUBLIC_CACHE_CONTROL,
  StorageError,
  type Bucket,
  type SignedUpload,
  type StorageService,
} from "./types";
import { isSafeKey } from "./keys";

export interface B2Config {
  /** S3 endpoint, e.g. https://s3.us-west-004.backblazeb2.com */
  endpoint: string;
  region: string;
  keyId: string;
  applicationKey: string;
  privateBucket: string;
  publicBucket: string;
}

/**
 * Backblaze B2 through its S3-compatible API. Requests are signed with
 * SigV4 by `aws4fetch`; URLs are path-style (`endpoint/bucket/key`).
 *
 * @param fetchImpl - Injected so tests can run without a network.
 */
export function createB2Driver(
  config: B2Config,
  fetchImpl: typeof fetch = fetch,
): StorageService {
  const aws = new AwsClient({
    accessKeyId: config.keyId,
    secretAccessKey: config.applicationKey,
    service: "s3",
    region: config.region,
    retries: 0,
  });
  const endpoint = config.endpoint.replace(/\/+$/, "");

  const bucketName = (bucket: Bucket) =>
    bucket === "private" ? config.privateBucket : config.publicBucket;

  function objectUrl(bucket: Bucket, key: string): string {
    if (!isSafeKey(key)) throw new StorageError("request_failed", "unsafe key");
    const path = key.split("/").map(encodeURIComponent).join("/");
    return `${endpoint}/${bucketName(bucket)}/${path}`;
  }

  async function send(
    url: string,
    init: {
      method: string;
      headers?: Record<string, string>;
      body?: Uint8Array<ArrayBuffer>;
    },
  ): Promise<Response> {
    const signed = await aws.sign(url, init);
    try {
      return await fetchImpl(signed);
    } catch {
      throw new StorageError("request_failed", "network error");
    }
  }

  const failed = (response: Response) =>
    new StorageError("request_failed", `storage answered ${response.status}`);

  return {
    async createUploadUrl(key, contentType): Promise<SignedUpload> {
      const url = new URL(objectUrl("private", key));
      url.searchParams.set("X-Amz-Expires", String(UPLOAD_URL_TTL_SECONDS));
      const signed = await aws.sign(url.toString(), {
        method: "PUT",
        aws: { signQuery: true },
      });
      return {
        url: signed.url,
        headers: { "Content-Type": contentType },
        expiresAt: new Date(Date.now() + UPLOAD_URL_TTL_SECONDS * 1000),
      };
    },

    async head(bucket, key) {
      const response = await send(objectUrl(bucket, key), { method: "HEAD" });
      if (response.status === 404) return null;
      if (!response.ok) throw failed(response);
      return { size: Number(response.headers.get("content-length") ?? 0) };
    },

    async get(bucket, key, maxBytes) {
      const response = await send(objectUrl(bucket, key), { method: "GET" });
      if (response.status === 404) throw new StorageError("not_found");
      if (!response.ok) throw failed(response);
      const declared = Number(response.headers.get("content-length"));
      if (Number.isFinite(declared) && declared > maxBytes) {
        await response.body?.cancel();
        throw new StorageError("too_large");
      }
      return readLimited(response, maxBytes);
    },

    async put(bucket, key, body, contentType) {
      const headers: Record<string, string> = { "Content-Type": contentType };
      if (bucket === "public") headers["Cache-Control"] = PUBLIC_CACHE_CONTROL;
      const response = await send(objectUrl(bucket, key), {
        method: "PUT",
        headers,
        body: new Uint8Array(body),
      });
      if (!response.ok) throw failed(response);
    },

    async delete(bucket, key) {
      const response = await send(objectUrl(bucket, key), { method: "DELETE" });
      if (response.status === 404) return;
      if (!response.ok) throw failed(response);
    },
  };
}

/** Reads a body but stops as soon as it passes `maxBytes`. */
async function readLimited(
  response: Response,
  maxBytes: number,
): Promise<Buffer> {
  if (!response.body) return Buffer.alloc(0);
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      throw new StorageError("too_large");
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}
