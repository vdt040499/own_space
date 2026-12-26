import "server-only";
import { messages } from "@/messages/en";
import { log } from "@/server/log";
import { StorageError } from "@/server/storage/types";
import { VideoError } from "@/server/video/types";

/** For answers only this person may see. */
export const PRIVATE = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
} as const;

const REASONS = {
  401: messages.download.login,
  403: messages.download.notAllowed,
  404: messages.download.missing,
  429: messages.download.tooMany,
  503: messages.download.unavailable,
} as const;

/** A short text page: the browser shows it when a download link is refused. */
export const refuse = (
  status: keyof typeof REASONS,
  headers: Record<string, string> = {},
): Response =>
  new Response(REASONS[status], {
    status,
    headers: {
      ...PRIVATE,
      "Content-Type": "text/plain; charset=utf-8",
      ...headers,
    },
  });

/** @param name - Made from a slug, so it needs no escaping. */
export const fileHeaders = (
  name: string,
  contentType: string,
): Record<string, string> => ({
  ...PRIVATE,
  "Content-Type": contentType,
  "Content-Disposition": `attachment; filename="${name}"`,
});

/** What a browser needs to show progress and to continue after a break. */
const PASSED_ON = [
  "accept-ranges",
  "content-length",
  "content-range",
  "etag",
  "last-modified",
];

/** A provider's MP4 file, or a part of it, passed on without storing it. */
export function passOnVideo(file: Response, own: HeadersInit): Response {
  const headers = new Headers(own);
  for (const name of PASSED_ON) {
    const value = file.headers.get(name);
    if (value) headers.set(name, value);
  }
  return new Response(file.body, { status: file.status, headers });
}

/** 503 when storage or the video provider failed; anything else is a bug. */
export function unavailable(kind: string, error: unknown): Response {
  if (!(error instanceof StorageError || error instanceof VideoError)) {
    throw error;
  }
  log.error("download.failed", { kind, error });
  return refuse(503);
}
