/**
 * Uploads one database dump to the private backup bucket, then checks that
 * the stored size matches. Runs in the `tools` container from
 * deploy/backup.sh. See docs/deploy.md.
 *
 * Usage: pnpm backup:upload /backups/2026-12-24T0300.dump
 */
import "dotenv/config";
import { readFile } from "node:fs/promises";
import { AwsClient } from "aws4fetch";
import { planBackupUpload } from "./backup-plan";

async function main(): Promise<void> {
  const file = process.argv[2];
  if (!file) throw new Error("Give the dump file to upload");
  const plan = planBackupUpload(process.env, file);
  const body = await readFile(file);

  const client = new AwsClient({
    accessKeyId: process.env.B2_BACKUP_KEY_ID as string,
    secretAccessKey: process.env.B2_BACKUP_APPLICATION_KEY as string,
    region: process.env.B2_REGION,
    service: "s3",
  });

  const put = await client.fetch(plan.url, { method: "PUT", body });
  if (!put.ok) throw new Error(`Upload failed with HTTP ${put.status}`);

  const head = await client.fetch(plan.url, { method: "HEAD" });
  const stored = Number(head.headers.get("content-length"));
  if (!head.ok || stored !== body.byteLength) {
    throw new Error(
      `Stored size ${stored} does not match ${body.byteLength} bytes`,
    );
  }
  process.stdout.write(
    `${JSON.stringify({
      time: new Date().toISOString(),
      level: "info",
      event: "backup.uploaded",
      bucket: plan.bucket,
      key: plan.key,
      bytes: body.byteLength,
    })}\n`,
  );
}

main().catch((error: unknown) => {
  // Messages name the problem only; planBackupUpload never puts values in them.
  process.stderr.write(
    `${error instanceof Error ? error.message : "Backup upload failed"}\n`,
  );
  process.exit(1);
});
