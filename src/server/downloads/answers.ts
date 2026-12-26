import "server-only";
import { messages } from "@/messages/en";
import { log } from "@/server/log";
import { StorageError } from "@/server/storage/types";
import { VideoError } from "@/server/video/types";

const PRIVATE = {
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

/** 503 when storage or the video provider failed; anything else is a bug. */
export function unavailable(kind: string, error: unknown): Response {
  if (!(error instanceof StorageError || error instanceof VideoError)) {
    throw error;
  }
  log.error("download.failed", { kind, error });
  return refuse(503);
}
