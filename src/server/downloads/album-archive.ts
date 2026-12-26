import "server-only";
import { photoFileName } from "@/lib/download-names";
import { MAX_DOWNLOAD_PHOTO_BYTES } from "@/lib/image-limits";
import { log } from "@/server/log";
import type { StorageService } from "@/server/storage/types";
import type { AlbumFiles } from "./find";
import { streamOf, zipChunks, type ZipFile } from "./zip";

/**
 * An album as one ZIP file. The first photo is read before this returns, so a
 * storage problem is known before the answer starts. When a later one cannot
 * be read the stream fails, and the browser reports a failed download.
 *
 * @throws {StorageError} When the first photo cannot be read.
 */
export async function albumArchive(
  { slug, bucket, keys }: AlbumFiles,
  storage: StorageService,
  now: Date,
): Promise<ReadableStream<Uint8Array>> {
  const read = (key: string) =>
    storage.get(bucket, key, MAX_DOWNLOAD_PHOTO_BYTES);
  let first: Buffer | null = await read(keys[0]!);

  async function* files(): AsyncGenerator<ZipFile> {
    try {
      for (const [index, key] of keys.entries()) {
        const data: Buffer = first ?? (await read(key));
        first = null;
        yield { name: photoFileName(slug, index + 1), data };
      }
    } catch (error) {
      log.error("download.cut", { slug, error });
      throw error;
    }
  }
  return streamOf(zipChunks(files(), now));
}
