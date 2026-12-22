import "server-only";
import { parseServerEnv, type ServerEnv } from "@/lib/env-schema";

/** Validated server configuration. Import config only from here. */
export const env: ServerEnv = parseServerEnv(process.env);
