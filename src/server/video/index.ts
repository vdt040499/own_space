import "server-only";
import { resolve } from "node:path";
import { env } from "@/server/env";
import { createBunnyDriver } from "./bunny-driver";
import { LOCAL_VIDEO_DIR } from "./dev-store";
import { createLocalVideoDriver } from "./local-driver";
import type { VideoService } from "./types";

export * from "./types";

let cached: VideoService | undefined;

/** The video service chosen by `VIDEO_DRIVER`. */
export function getVideoService(): VideoService {
  cached ??= createDriver();
  return cached;
}

function createDriver(): VideoService {
  if (env.VIDEO_DRIVER === "bunny") {
    // env-schema guarantees these are set when the driver is bunny.
    return createBunnyDriver({
      libraryId: env.BUNNY_LIBRARY_ID!,
      apiKey: env.BUNNY_API_KEY!,
      webhookSecret: env.BUNNY_WEBHOOK_SECRET!,
      tokenKey: env.BUNNY_TOKEN_KEY!,
      siteOrigin: env.APP_ORIGIN,
    });
  }
  return createLocalVideoDriver({
    // Development-only driver: keep this path out of production file tracing.
    rootDir: resolve(/*turbopackIgnore: true*/ process.cwd(), LOCAL_VIDEO_DIR),
    baseUrl: env.APP_ORIGIN,
    secret: env.SESSION_SECRET,
  });
}
