import "server-only";
import { env } from "@/server/env";
import { verifyDevUpload } from "@/server/storage/dev-signature";

/** The fake video provider exists only for the `local` driver in `next dev`. */
export function devVideoDisabled(): boolean {
  return process.env.NODE_ENV !== "development" || env.VIDEO_DRIVER !== "local";
}

/** Checks the upload headers. Returns the video id they were signed for. */
export function signedVideoId(headers: Headers): string | null {
  const id = headers.get("VideoId") ?? "";
  const exp = Number(headers.get("AuthorizationExpire"));
  const signature = headers.get("AuthorizationSignature") ?? "";
  const now = Math.floor(Date.now() / 1000);
  return id && verifyDevUpload(id, exp, signature, now, env.SESSION_SECRET)
    ? id
    : null;
}

export const TUS_HEADERS = { "Tus-Resumable": "1.0.0" };
