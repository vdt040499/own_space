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
| Private | *(blank: all files)* | 7 | 1 |
| Public | *(blank: all files)* | *(blank)* | 1 |

Never set "uploading to hiding" on the public bucket: it would remove published pages.

A chapter that failed processing keeps its originals for "Thử lại". After 7 days they are gone, and the chapter needs a fresh upload.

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

4. Check a missing file: stop the server while a chapter is processing, delete one of its `uploads/` files in the console, start again and press "Thử lại". The message should say the upload is missing. If it says storage could not be reached, add `listFiles` to the app key.

A CORS error in the browser console during upload means step 3 is missing this origin.
