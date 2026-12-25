import type { UploadFileInfo } from "@/lib/admin-schemas";
import type { UploadTicket } from "@/lib/upload-client";
import { UPLOAD_EXTENSIONS, type UploadExtension } from "./keys";
import type { StorageService } from "./types";

/**
 * Signed upload URLs for a batch of files, in the same order. The server picks
 * every key, so the browser can only write where `newKey` points.
 */
export async function signUploads(
  files: readonly Pick<UploadFileInfo, "type">[],
  newKey: (ext: UploadExtension) => string,
  storage: StorageService,
): Promise<UploadTicket[]> {
  return Promise.all(
    files.map(async ({ type }) => {
      const key = newKey(UPLOAD_EXTENSIONS[type]);
      const { url, headers } = await storage.createUploadUrl(key, type);
      return { key, url, headers };
    }),
  );
}
