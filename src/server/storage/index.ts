import "server-only";
import { resolve } from "node:path";
import { env } from "@/server/env";
import { createB2Driver } from "./b2-driver";
import { createLocalDriver } from "./local-driver";
import type { StorageService } from "./types";

export * from "./types";

/** Folder (relative to the project) the `local` driver writes to. */
export const LOCAL_STORAGE_DIR = ".dev-storage";

let cached: StorageService | undefined;

/** The storage service chosen by `STORAGE_DRIVER`. */
export function getStorage(): StorageService {
  cached ??= createDriver();
  return cached;
}

function createDriver(): StorageService {
  if (env.STORAGE_DRIVER === "b2") {
    // env-schema guarantees these are set when the driver is b2.
    return createB2Driver({
      endpoint: env.B2_ENDPOINT!,
      region: env.B2_REGION!,
      keyId: env.B2_KEY_ID!,
      applicationKey: env.B2_APPLICATION_KEY!,
      privateBucket: env.B2_PRIVATE_BUCKET!,
      publicBucket: env.B2_PUBLIC_BUCKET!,
    });
  }
  return createLocalDriver({
    // Development-only driver: keep this path out of production file tracing.
    rootDir: resolve(
      /*turbopackIgnore: true*/ process.cwd(),
      LOCAL_STORAGE_DIR,
    ),
    baseUrl: env.APP_ORIGIN,
    secret: env.SESSION_SECRET,
  });
}
