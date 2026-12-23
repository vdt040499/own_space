import { basename } from "node:path";

/** Dumps are named by their UTC time, e.g. 2026-12-24T0300.dump. */
const DUMP_NAME = /^\d{4}-\d{2}-\d{2}T\d{4}\.dump$/;
/** Folder inside the backup bucket. */
const KEY_PREFIX = "db";

const REQUIRED = [
  "B2_ENDPOINT",
  "B2_REGION",
  "B2_BACKUP_BUCKET",
  "B2_BACKUP_KEY_ID",
  "B2_BACKUP_APPLICATION_KEY",
] as const;

export type BackupPlan = { bucket: string; key: string; url: string };

/**
 * Where one database dump goes. Pure, so the safety rules are testable.
 *
 * @param env - Usually `process.env`.
 * @param file - Path of the dump; only its name is used.
 * @throws Error naming the problem, never a value: a missing variable, a
 *   backup bucket equal to the public one (dumps hold password hashes and
 *   sessions), or a file that is not a dump named by its time.
 */
export function planBackupUpload(
  env: Record<string, string | undefined>,
  file: string,
): BackupPlan {
  for (const name of REQUIRED) {
    if (!env[name]) throw new Error(`${name} is not set`);
  }
  const bucket = env.B2_BACKUP_BUCKET as string;
  if (bucket === env.B2_PUBLIC_BUCKET) {
    throw new Error("B2_BACKUP_BUCKET must not be the public bucket");
  }
  const name = basename(file);
  if (!DUMP_NAME.test(name)) {
    throw new Error("Unexpected file name: expected YYYY-MM-DDTHHMM.dump");
  }
  const key = `${KEY_PREFIX}/${name}`;
  const endpoint = (env.B2_ENDPOINT as string).replace(/\/+$/, "");
  return { bucket, key, url: `${endpoint}/${bucket}/${key}` };
}
