/**
 * Sets the CORS rule that lets browsers upload to the private bucket.
 *
 * The app's own key must not be able to change buckets, so this takes the
 * master key, makes a key that expires in 15 minutes, and uses that one for
 * the S3 call. Nothing is written to disk. See docs/b2-setup.md.
 *
 * Usage:
 *   B2_MASTER_KEY_ID=… B2_MASTER_KEY=… pnpm tsx scripts/b2-set-cors.ts <origin>…
 *
 * This REPLACES every S3 CORS rule on the bucket, so list every origin.
 */
import "dotenv/config";
import { createHash } from "node:crypto";
import { AwsClient } from "aws4fetch";

const AUTHORIZE_URL =
  "https://api.backblazeb2.com/b2api/v4/b2_authorize_account";
const TEMP_KEY_SECONDS = 900;

function env(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
}

async function json<T>(response: Response, what: string): Promise<T> {
  if (!response.ok) {
    throw new Error(
      `${what} failed: ${response.status} ${await response.text()}`,
    );
  }
  return (await response.json()) as T;
}

function corsXml(origins: string[]): string {
  const allowed = origins
    .map((origin) => `<AllowedOrigin>${origin}</AllowedOrigin>`)
    .join("");
  return `<CORSConfiguration><CORSRule>${allowed}<AllowedMethod>PUT</AllowedMethod><AllowedHeader>content-type</AllowedHeader><MaxAgeSeconds>3600</MaxAgeSeconds></CORSRule></CORSConfiguration>`;
}

async function main(): Promise<void> {
  // `new URL().origin` drops a trailing slash and keeps the XML safe.
  const origins = process.argv.slice(2).map((arg) => new URL(arg).origin);
  if (origins.length === 0) throw new Error("Give at least one origin");
  const bucket = env("B2_PRIVATE_BUCKET");
  const endpoint = env("B2_ENDPOINT").replace(/\/+$/, "");
  const basic = Buffer.from(
    `${env("B2_MASTER_KEY_ID")}:${env("B2_MASTER_KEY")}`,
  ).toString("base64");

  const account = await json<{
    accountId: string;
    authorizationToken: string;
    apiInfo: { storageApi: { apiUrl: string } };
  }>(
    await fetch(AUTHORIZE_URL, {
      headers: { Authorization: `Basic ${basic}` },
    }),
    "Authorizing with the master key",
  );

  const call = async <T>(name: string, body: object): Promise<T> =>
    json<T>(
      await fetch(`${account.apiInfo.storageApi.apiUrl}/b2api/v4/${name}`, {
        method: "POST",
        headers: { Authorization: account.authorizationToken },
        body: JSON.stringify(body),
      }),
      name,
    );

  const { buckets } = await call<{ buckets: { bucketId: string }[] }>(
    "b2_list_buckets",
    { accountId: account.accountId, bucketName: bucket },
  );
  if (!buckets[0]) throw new Error(`No bucket named ${bucket}`);

  const key = await call<{ applicationKeyId: string; applicationKey: string }>(
    "b2_create_key",
    {
      accountId: account.accountId,
      keyName: "temp-set-cors",
      capabilities: ["listBuckets", "readBuckets", "writeBuckets"],
      bucketIds: [buckets[0].bucketId],
      validDurationInSeconds: TEMP_KEY_SECONDS,
    },
  );

  const aws = new AwsClient({
    accessKeyId: key.applicationKeyId,
    secretAccessKey: key.applicationKey,
    service: "s3",
    region: env("B2_REGION"),
  });
  const url = `${endpoint}/${bucket}?cors`;
  const body = corsXml(origins);
  const put = await aws.fetch(url, {
    method: "PUT",
    headers: {
      "Content-MD5": createHash("md5").update(body).digest("base64"),
    },
    body,
  });
  if (!put.ok) {
    throw new Error(`PutBucketCors failed: ${put.status} ${await put.text()}`);
  }

  const read = await aws.fetch(url);
  console.log(`CORS on ${bucket} is now:\n${await read.text()}`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Setting CORS failed");
  process.exit(1);
});
