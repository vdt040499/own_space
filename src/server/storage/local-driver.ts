import { mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { dirname, resolve, sep } from "node:path";
import { UPLOAD_URL_TTL_SECONDS } from "@/lib/image-limits";
import { signDevUpload } from "./dev-signature";
import { isSafeKey } from "./keys";
import {
  StorageError,
  type Bucket,
  type SignedUpload,
  type StorageService,
} from "./types";

/** Route that receives development uploads (see `src/app/dev-storage`). */
export const DEV_UPLOAD_PATH = "/dev-storage/upload";

export interface LocalDriverOptions {
  rootDir: string;
  /** Origin of the app, used to build upload URLs. */
  baseUrl: string;
  /** Secret that signs upload URLs. */
  secret: string;
  now?: () => number;
}

/**
 * Stores files on disk. For development and tests only, so the whole upload
 * flow works without cloud credentials.
 */
export function createLocalDriver(options: LocalDriverOptions): StorageService {
  const root = resolve(options.rootDir);
  const now = options.now ?? Date.now;

  /** Maps a key to a path and proves it stays inside the bucket folder. */
  function pathFor(bucket: Bucket, key: string): string {
    if (!isSafeKey(key)) throw new StorageError("request_failed", "unsafe key");
    const bucketRoot = resolve(root, bucket);
    const full = resolve(bucketRoot, key);
    if (!full.startsWith(bucketRoot + sep)) {
      throw new StorageError("request_failed", "unsafe key");
    }
    return full;
  }

  return {
    async createUploadUrl(key, contentType): Promise<SignedUpload> {
      if (!isSafeKey(key))
        throw new StorageError("request_failed", "unsafe key");
      const exp = Math.floor(now() / 1000) + UPLOAD_URL_TTL_SECONDS;
      const url = new URL(DEV_UPLOAD_PATH, options.baseUrl);
      url.searchParams.set("key", key);
      url.searchParams.set("exp", String(exp));
      url.searchParams.set("sig", signDevUpload(key, exp, options.secret));
      return {
        url: url.toString(),
        headers: { "Content-Type": contentType },
        expiresAt: new Date(exp * 1000),
      };
    },

    async head(bucket, key) {
      try {
        const info = await stat(pathFor(bucket, key));
        return info.isFile() ? { size: info.size } : null;
      } catch (error) {
        if (isMissing(error)) return null;
        throw error;
      }
    },

    async get(bucket, key, maxBytes) {
      const path = pathFor(bucket, key);
      try {
        const info = await stat(path);
        if (info.size > maxBytes) throw new StorageError("too_large");
        return await readFile(path);
      } catch (error) {
        if (isMissing(error)) throw new StorageError("not_found");
        throw error;
      }
    },

    async put(bucket, key, body) {
      const path = pathFor(bucket, key);
      await mkdir(dirname(path), { recursive: true });
      await writeFile(path, body);
    },

    async delete(bucket, key) {
      await rm(pathFor(bucket, key), { force: true });
    },
  };
}

function isMissing(error: unknown): boolean {
  return (
    error instanceof Error &&
    "code" in error &&
    (error.code === "ENOENT" || error.code === "ENOTDIR")
  );
}
