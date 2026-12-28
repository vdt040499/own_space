# Backblaze B2 setup

Needed for production, and for a live check from a development machine. Without it, `STORAGE_DRIVER=local` stores files in `.dev-storage/`.

## 1. Two buckets

| Bucket | Privacy | Holds |
|---|---|---|
| Originals (`B2_PRIVATE_BUCKET`) | Private | Uploaded files under `uploads/`, kept only until processing succeeds |
| Pages (`B2_PUBLIC_BUCKET`) | Public | WebP pages and covers |

Note the region shown with the bucket's S3 endpoint, for example `us-west-004`.

## 2. Application key for the app

The app reads, writes and deletes files. It never lists files or changes buckets, so the key needs only:

- `readFiles`
- `writeFiles`
- `deleteFiles`

Backblaze does not publish a table of S3 calls to capabilities; this list comes from the capability descriptions and is confirmed by the live check below. Extra read-only capabilities such as `listFiles` do no harm but are not needed.

The web console limits a key to one bucket or to all of them. A key for exactly these two buckets is made with [`b2_create_key`](https://www.backblaze.com/apidocs/b2-create-key) (Native API v4) and the `bucketIds` field:

```json
{
  "accountId": "<account id>",
  "keyName": "own-space-app",
  "capabilities": ["readFiles", "writeFiles", "deleteFiles"],
  "bucketIds": ["<private bucket id>", "<public bucket id>"]
}
```

The `applicationKey` in the answer is shown once. The S3-compatible API does not accept the master key, so the app must use a key like this one. After setup, keep the master key out of `.env` and regenerate it if it was ever stored in a file.

## 3. CORS on the private bucket

Browsers upload originals with a signed `PUT`, so the private bucket must allow the site's origin. The public bucket needs no rule: pages are loaded with `<img>`.

```bash
read -rs B2_MASTER_KEY   # paste the master key; it is not echoed or saved
export B2_MASTER_KEY
B2_MASTER_KEY_ID=<master key id> pnpm tsx scripts/b2-set-cors.ts https://your-site.example http://localhost:3000
unset B2_MASTER_KEY
```

The script makes a key that expires after 15 minutes and calls [`PutBucketCors`](https://www.backblaze.com/apidocs/s3-put-bucket-cors) with: your origins, method `PUT`, header `content-type`, max age 3600. It **replaces** the S3 CORS rules of the bucket, so pass every origin each time. Rules made with the Native API are separate and are not changed by it ([CORS rules](https://www.backblaze.com/docs/cloud-storage-cross-origin-resource-sharing-rules)).

## 4. Lifecycle rules

The app's deletes leave hidden versions behind, and abandoned uploads leave originals. In the web console: **Buckets → Lifecycle Settings → Use custom lifecycle rules** ([docs](https://www.backblaze.com/docs/cloud-storage-lifecycle-rules)).

| Bucket | File path | Days from uploading to hiding | Days from hiding to deleting |
|---|---|---|---|
| Private | `uploads/` | 7 | 1 |
| Private | `covers/` | *(blank)* | 1 |
| Private | `comics/` | *(blank)* | 1 |
| Private | `albums/` | *(blank)* | 1 |
| Public | *(blank: all files)* | *(blank)* | 1 |

Never set "uploading to hiding" on the public bucket: it would remove published pages.

The private bucket also holds the covers, pages and photos of owner-only titles, under `covers/`, `comics/` and `albums/`, and for every edited album photo the file from before the edit (`albums/…/unedited.webp`), also of public albums. They must stay, so it may have **no rule for all files** with "uploading to hiding": where several rules match a file, B2 uses the smallest number of days.

A chapter that failed processing keeps its originals for "Try again". After 7 days they are gone, and the chapter needs a fresh upload.

## 5. Environment variables

| Variable | Value |
|---|---|
| `STORAGE_DRIVER` | `b2` |
| `B2_ENDPOINT` | `https://s3.<region>.backblazeb2.com` |
| `B2_REGION` | for example `us-west-004` |
| `B2_KEY_ID` | `applicationKeyId` of the app key |
| `B2_APPLICATION_KEY` | `applicationKey` of the app key |
| `B2_PRIVATE_BUCKET` | name of the originals bucket |
| `B2_PUBLIC_BUCKET` | name of the pages bucket |
| `NEXT_PUBLIC_CDN_URL` | see below |

Only `NEXT_PUBLIC_CDN_URL` reaches the browser. It is built into the app, so build again after changing it.

## 6. Public address of the pages, with or without a CDN

**Without a CDN**, use the bucket's friendly URL. Open any file in the public bucket, copy the host of its "Friendly URL" (such as `f004.backblazeb2.com`), and set:

```text
NEXT_PUBLIC_CDN_URL=https://f004.backblazeb2.com/file/<public bucket>
```

The S3-style address, `https://s3.<region>.backblazeb2.com/<public bucket>`, also serves public files without a CDN (checked in the live check).

**With Cloudflare** in front ([full steps](https://www.backblaze.com/docs/cloud-storage-deliver-public-backblaze-b2-content-through-cloudflare-cdn)):

1. A proxied CNAME, such as `img.your-site.example`, pointing at the friendly URL's host.
2. A URL rewrite Transform Rule on that hostname with the path `concat("/file/<public bucket>", http.request.uri.path)`.
3. SSL/TLS mode "Full (Strict)".
4. `NEXT_PUBLIC_CDN_URL=https://img.your-site.example`

## 7. Live check

Uses real storage, which Backblaze may bill.

1. Put the values above in `.env`, then run `pnpm dev`.
2. Log in as `ADMIN` and upload, process and publish a 30-page chapter.
3. Check that the private bucket has no `uploads/` files left for that chapter, that page images load from `NEXT_PUBLIC_CDN_URL`, and that the reader shows every page.

4. Check a missing file: stop the server while a chapter is processing, delete one of its `uploads/` files in the console, start again and press "Try again". The message should say the upload is missing. If it says storage could not be reached, add `listFiles` to the app key.

A CORS error in the browser console during upload means step 3 is missing this origin.

## 8. Backup bucket

Database dumps hold password hashes and sessions, so they go to a third bucket that only the backup job can write to. `deploy/backup.sh` uploads one dump a day; see `docs/deploy.md`.

1. **Create Bucket**: private, any unique name (for example `own-space-backups`). Turn **Default Encryption** (SSE-B2) on in the bucket settings.
2. Lifecycle rule (section 4 explains the columns): file path `db/`, 30 days from uploading to hiding, 1 day from hiding to deleting. A dump is kept for 30 days.
3. A key for this bucket only, with `b2_create_key` as in section 2:

   ```json
   {
     "accountId": "<account id>",
     "keyName": "own-space-backup",
     "capabilities": ["writeFiles", "readFiles"],
     "bucketIds": ["<backup bucket id>"]
   }
   ```

   No `deleteFiles`: a leaked backup key can add files but cannot remove old dumps. `readFiles` lets the upload check the stored size.
4. Put the bucket name, key id and key in `B2_BACKUP_BUCKET`, `B2_BACKUP_KEY_ID` and `B2_BACKUP_APPLICATION_KEY` on the VPS. The upload refuses to run if the backup bucket is the public bucket.

## 9. Caps & Alerts

Without caps, B2 charges have no upper limit. From [Backblaze's caps documentation](https://www.backblaze.com/docs/cloud-storage-data-caps-and-alerts), read on 2026-12-23:

- Caps are **daily dollar amounts** for storage, downloads, and Class A, B and C transactions. Class D transactions cannot be capped.
- Alerts arrive by email at 75% and 100% of each cap.
- Caps are set only in the web console: **B2 Cloud Storage → Caps & Alerts → Edit Caps**. Changes can take up to 10 minutes.
- A request over a cap fails with HTTP 403. For this site that means **page images stop loading until the next day**; the reader shows its "Try again" button.

Set every cap a few times above normal use, so a real spike sends an email well before anything stops. Look at **Reports** after the first weeks and adjust. Values chosen on 2026-12-24:

| Cap | Value per day | Why |
|---|---|---|
| Storage | $0.10 | Grows slowly with new chapters; a jump means something uploads in a loop |
| Download bandwidth | $0.10 | Free up to 3× the stored data, or through a partner CDN; a jump means images bypass the CDN or a link spread |
| Class B transactions | $0.10 | Reads; mostly CDN cache misses |
| Class C transactions | $0.10 | Listing and key calls; the app makes almost none |

Make sure the alert email is one you read.
