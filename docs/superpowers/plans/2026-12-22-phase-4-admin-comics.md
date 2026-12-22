# Phase 4: Admin Comics Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The owner manages titles, genres and chapters from `/admin`. Page images upload straight from the browser to storage. The server checks them, converts them to WebP and publishes them. Readers can never reach anything under admin.

**Architecture:**
- **Storage:** all storage goes through one server-only `StorageService` with two drivers.
  - `b2` talks to Backblaze B2's S3-compatible API with SigV4 signatures from `aws4fetch`.
  - `local` stores files on disk under `.dev-storage/`. It is for development and tests only, so the whole upload flow runs without cloud credentials. It refuses to start in production.
- **Upload flow:**
  1. The browser asks for short-lived signed PUT URLs.
  2. It uploads the originals to the private bucket.
  3. It sends the ordered list of keys to a "process" action.
  4. A queue in the Node process checks each original's real size and type (magic bytes, then a full decode), converts it with `sharp`, and writes WebP files to the public bucket. The chapter ends `READY` or `FAILED` with a coded error.
  5. The admin previews the chapter, then publishes it.
- **Access:** admin pages and actions call `requireAdmin()`, which calls Next's `forbidden()` (HTTP 403). The proxy also returns 403 for any `/admin` request from a non-admin, so the status is right even when the page streams.

**Tech Stack:** Next.js 16.5.3, Prisma 7.10.1, `aws4fetch` 1.0.20 (new), `sharp` 0.35.6 (new), Zod 4, Vitest 5, Playwright 1.66.1.

**Spec:** `docs/superpowers/specs/2026-12-22-comic-video-site-design.md` sections 5 (Comic upload), 6, 7 (Phase 4) and 8. Task list source: `PLAN.md` Phase 4.

## Global Constraints

- **New dependencies** (each needs its reason in the commit):
  - `aws4fetch`: signs S3 requests and presigned URLs. It has no dependencies, about 10 KB, MIT. The AWS SDK v3 would do the same with about 100 packages.
  - `sharp`: decodes, checks and converts images. The spec names it. Set `sharp: true` under `allowBuilds` in `pnpm-workspace.yaml`.
  - Nothing else. Drag-to-reorder uses native HTML drag-and-drop plus up/down buttons. Type detection is hand-written from magic bytes.
- **Facts this plan relies on:**
  - `forbidden()` needs `experimental.authInterrupts: true` (bundled Next docs, `forbidden.md`). It works in Server Components, Server Functions and Route Handlers.
  - The proxy runs on the Node.js runtime by default (`proxy.md`), so it may read the database.
  - B2's S3 API supports presigned **PUT** but not presigned POST.
  - B2 needs a CORS rule that allows the browser origin to use PUT with the `content-type` header. Check the exact operation name in the official CORS docs before writing the guide.
  - A B2 key limited to several buckets is made with `b2_create_key` and `bucketIds` (Native API v4).
- **Keys and access:**
  - The database stores keys, never URLs.
  - Private keys look like `uploads/<chapterId>/<uuid>.<jpg|png|webp>`, created only by the server.
  - Public keys look like `comics/<titleId>/<chapterId>/<runId>/<position>.webp` and `covers/<titleId>/<runId>.webp`.
  - Each processing run gets a new `runId`, so public files never change after being written and can be cached forever.
  - B2 keys exist only in server-only code. No `NEXT_PUBLIC_` variable holds a secret.
- **Image limits** (constants in `src/lib/image-limits.ts`):
  - Accepted types: JPEG, PNG and WebP.
  - At most 30 MB per original, 300 pages per chapter and 100 million input pixels.
  - Pages come out at most 1600 px wide (never enlarged), WebP quality 82, auto-rotated by EXIF, with metadata removed.
  - An output taller than 4096 px is cut into equal slices no taller than 4096 px, so long vertical strips become several pages and stay under WebP's 16383 px limit.
  - Covers come out at most 600 px wide.
- **Signed upload URLs:** they expire after 10 minutes, and one call signs at most 50.
- **Chapter status rules:**
  - New chapters start as `DRAFT`.
  - Processing goes `PROCESSING` → `READY` or `FAILED`.
  - Publishing goes `READY` → `PUBLISHED`, and unpublishing goes back to `READY`.
  - A `PUBLISHED` chapter cannot be re-uploaded or processed until it is unpublished.
  - Processing the same chapter twice at the same time is impossible: the status change is one conditional update.
- **Processing errors** are stored in `Chapter.error` as JSON `{ "code": ProcessingErrorCode, "page"?: number }`. The admin screen turns the code into a Vietnamese message. Codes: `missing_upload`, `too_large`, `invalid_type`, `decode_failed`, `too_many_pixels`, `storage`, `interrupted`, `unknown`.
- **Every admin server action:**
  - is built with `adminAction(schema, handler)`;
  - checks `requireAdmin()` first;
  - validates its input with a Zod schema from `src/lib/admin-schemas.ts`;
  - returns `ActionResult<T>`.
  A guard test enforces this.
- **UI:** Vietnamese text in `src/messages/vi.ts`, Tailwind only, no inline styles, existing shadcn components and tokens.
- **Node and checks:** Node 26.15.1, pnpm 12.30.1. `pnpm check`, `pnpm test:db` and `pnpm e2e` stay green. Tests use the `local` driver; the `b2` driver is tested against a fake `fetch`, and against real B2 only in Task 7.

**Decisions made by this plan (owner may override):**
- **`STORAGE_DRIVER=local|b2`.**
  - `local` is the default outside production. Production requires `b2`, and the startup check fails otherwise.
  - In development `NEXT_PUBLIC_CDN_URL=http://localhost:3000/dev-storage/public`.
  - The existing `/dev-images` route stays for the seed's sample pages.
- **Signed URLs for the `local` driver** have the form `/dev-storage/upload?key=…&exp=…&sig=…`. The signature is an HMAC-SHA256 of key and expiry with `SESSION_SECRET`. The route returns 404 when `NODE_ENV=production` or the driver is not `local`.
- **Originals are deleted after a chapter becomes `READY`**, since they are no longer needed. "Retry" exists for `FAILED` chapters, whose originals are kept. The B2 guide adds a lifecycle rule that removes `uploads/` files older than 7 days (orphans from abandoned uploads). A second rule removes hidden versions after 1 day in both buckets.
- **Old public files:** after a successful re-run, the previous run's public files are deleted (best effort). A failed delete is logged and ignored.
- **Background work:**
  - One chapter is processed at a time.
  - Pages inside a chapter are processed 2 at a time.
  - At startup (`instrumentation.ts`, Node runtime only), chapters left in `PROCESSING` are marked `FAILED` with code `interrupted`.
- **Page order in the uploader:**
  - Files are first sorted by natural file-name order (`Intl.Collator` with `numeric: true`), so `2.jpg` comes before `10.jpg`.
  - The admin can then drag (desktop) or use up/down buttons (touch and keyboard).
  - The final order is sent with "Xử lý" (Process).
- **Status updates:** the chapter page refreshes itself every 2 seconds while the chapter is `PROCESSING` (`router.refresh()`).
- **Admin routes:**
  - `/admin` (titles, plus chapters needing attention)
  - `/admin/genres`
  - `/admin/titles/new`, `/admin/titles/[id]`
  - `/admin/titles/[id]/chapters/new`
  - `/admin/chapters/[id]`, `/admin/chapters/[id]/preview`
  - A "Quản trị" link appears in the site header for ADMIN only.
- **Video titles:** the admin can create and edit them, but episodes are Phase 5.
- **Deleting:**
  - A chapter can be deleted in any status. Its rows go at once, and its storage files are deleted in the background (best effort).
  - A genre can be deleted even if in use; its links are removed.
  - A title can be deleted only when it has no chapters or episodes.

## Review Focus

1. **Keys sent to "process" that the server did not issue for this chapter** must be rejected before any storage call, with no status change. Examples: another chapter's prefix, `../`, a public key, a duplicate, or more than 300 keys. Tested in Task 5.
2. **A small file that decodes to a huge image** (a decompression bomb, e.g. a 50 KB PNG of 20000×20000) must fail with `too_many_pixels` and not exhaust memory. Tested in Task 2.
3. **Pressing "Process" twice quickly**, or "Process" while already `PROCESSING`, must run one job. The second call returns an error. Tested in Task 5.
4. **A READER calling an admin server action directly** (with the action id, bypassing the UI) gets 403, and nothing changes in the database. Tested in Task 6 (e2e).
5. **The `local` driver's upload route** must reject a bad or expired signature and a key that escapes `.dev-storage` (`..`, absolute paths, backslashes), and must be 404 in production. Tested in Task 1.

---

### Task 1: Storage service (local and B2 drivers)

**Files:**
- Create: `src/server/storage/types.ts`, `index.ts` (driver selection), `local-driver.ts`, `b2-driver.ts`, `keys.ts`, `dev-signature.ts`
- Create: `src/app/dev-storage/upload/route.ts` (PUT), `src/app/dev-storage/[bucket]/[...key]/route.ts` (GET)
- Modify: `src/lib/env-schema.ts` (`STORAGE_DRIVER`, `B2_*` required when the driver is `b2`; `local` refused in production), `.env.example`, `vitest.config.mts`, `.github/workflows/ci.yml`, `playwright.config.ts` (`NEXT_PUBLIC_CDN_URL` → `/dev-storage/public`), `.gitignore` (`/.dev-storage/`), `test/require-auth.test.ts` (both dev-storage routes are public on purpose: dev only, signature-checked)
- Modify: `package.json` (`aws4fetch`)
- Test: `src/server/storage/keys.test.ts`, `dev-signature.test.ts`, `local-driver.test.ts`, `b2-driver.test.ts`, `src/lib/env-schema.test.ts`

**Interfaces:**
- Produces:
  ```ts
  type Bucket = "private" | "public";
  interface StorageService {
    createUploadUrl(key: string, contentType: string): Promise<{ url: string; headers: Record<string, string>; expiresAt: Date }>;
    head(bucket: Bucket, key: string): Promise<{ size: number } | null>;
    get(bucket: Bucket, key: string, maxBytes: number): Promise<Buffer>; // throws StorageError("too_large") past maxBytes
    put(bucket: Bucket, key: string, body: Buffer, contentType: string): Promise<void>; // public objects get Cache-Control immutable
    delete(bucket: Bucket, key: string): Promise<void>; // missing object is not an error
  }
  class StorageError extends Error { code: "too_large" | "not_found" | "request_failed" }
  ```
  - `getStorage(): StorageService` is the server-only singleton chosen by `STORAGE_DRIVER`.
  - `keys.ts`:
    - `newUploadKey(chapterId, ext)`
    - `isUploadKeyFor(chapterId, key): boolean`
    - `pageKey(titleId, chapterId, runId, position)`
    - `coverKey(titleId, runId)`
    - `newCoverUploadKey(titleId, ext)`
    - `isCoverUploadKeyFor(titleId, key)`
    - `UPLOAD_EXTENSIONS = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" }`
  - `dev-signature.ts`: `signDevUpload(key, exp)`, `verifyDevUpload(key, exp, sig, now)`.
  - `createB2Driver(config, fetchImpl = fetch)` and `createLocalDriver(rootDir, baseUrl)`, exported for tests.

- [ ] **Step 1: Write the failing unit tests**
  - `keys.test.ts`:
    - `newUploadKey("c1","png")` matches `/^uploads\/c1\/[0-9a-f-]{36}\.png$/`.
    - `isUploadKeyFor("c1", k)` is false for `uploads/c2/<uuid>.png`, `uploads/c1/../x.png`, `comics/…`, `uploads/c1/<uuid>.gif` and `uploads/c1/<uuid>.png/x`.
    - `pageKey("t","c","r",3)` gives `"comics/t/c/r/3.webp"`.
  - `dev-signature.test.ts`:
    - A good signature verifies.
    - A changed key, changed expiry or past expiry fails.
    - The comparison is constant-time: the implementation uses `timingSafeEqual` with a length check first.
  - `local-driver.test.ts` (temp dir):
    - put, head, get and delete round-trip.
    - `get` past `maxBytes` throws `too_large`.
    - Keys with `..`, `\`, a leading `/` or a NUL byte throw before touching disk.
    - `createUploadUrl` returns a URL whose query verifies.
  - `b2-driver.test.ts` (fake `fetch` that records requests):
    - `createUploadUrl` gives a URL on `<endpoint>/<privateBucket>/<key>` with `X-Amz-Algorithm=AWS4-HMAC-SHA256`, `X-Amz-Expires=600` and an `X-Amz-Signature`. The key id may appear in `X-Amz-Credential`, but the application key never appears.
    - `head` maps 404 to `null`.
    - `put` to public sends `Cache-Control: public, max-age=31536000, immutable`.
    - `get` stops reading and throws `too_large` once a streamed body passes `maxBytes`.
  - `env-schema.test.ts`:
    - `STORAGE_DRIVER=b2` without `B2_KEY_ID` fails, naming the variable.
    - `NODE_ENV=production` with `STORAGE_DRIVER=local` fails.
- [ ] **Step 2: Run** `pnpm test`. Expected: FAIL, modules missing.
- [ ] **Step 3: Add `aws4fetch` and implement.**
  - The B2 driver uses `AwsClient` with `service: "s3"` and `region: B2_REGION`, and path-style URLs.
  - Presigning uses `aws.sign(url, { method: "PUT", aws: { signQuery: true } })` with `X-Amz-Expires` set on the URL first.
  - The local driver writes to `<root>/<bucket>/<key>`, after checking the resolved path stays inside the root.
- [ ] **Step 4: Implement the two dev-storage route handlers.**
  - Both return 404 unless `NODE_ENV=development` and the driver is `local`.
  - `PUT /dev-storage/upload`:
    - Validates the query with Zod.
    - Verifies the signature.
    - Refuses bodies over `MAX_UPLOAD_BYTES` (413).
    - Stores the file in the private bucket.
    - Answers 200 with CORS headers for `APP_ORIGIN`.
  - `GET /dev-storage/[bucket]/[...key]` serves **public** files only, with their content type and an immutable cache header.
- [ ] **Step 5: Run** `pnpm test` and `pnpm typecheck`. Expected: PASS.
- [ ] **Step 6: Commit**
  - `feat(storage): add StorageService with local and B2 drivers`, with the reason for `aws4fetch` in the body.

### Task 2: Image checks and WebP conversion

**Files:**
- Modify: `pnpm-workspace.yaml` (`sharp: true`), `package.json` (`sharp`)
- Create: `src/lib/image-limits.ts`, `src/server/images/detect-type.ts`, `src/server/images/convert.ts`
- Create: `test/fixtures/images.ts`, a helper that builds test images in memory with `sharp`; no binary fixtures in git
- Test: `src/server/images/detect-type.test.ts`, `src/server/images/convert.test.ts`

**Interfaces:**
- Produces:
  - `image-limits.ts`:
    - `MAX_UPLOAD_BYTES = 30 * 1024 * 1024`
    - `MAX_PAGES_PER_CHAPTER = 300`
    - `MAX_INPUT_PIXELS = 100_000_000`
    - `PAGE_MAX_WIDTH = 1600`, `COVER_MAX_WIDTH = 600`
    - `WEBP_QUALITY = 82`
    - `MAX_PAGE_HEIGHT = 4096`
    - `UPLOAD_URL_TTL_SECONDS = 600`, `MAX_UPLOADS_PER_REQUEST = 50`
  - `detectImageType(head: Uint8Array): "image/jpeg" | "image/png" | "image/webp" | null`. It reads only the first 12 bytes: `FF D8 FF`, `89 50 4E 47 0D 0A 1A 0A`, and `RIFF????WEBP`.
  - `convertPage(input: Buffer): Promise<{ slices: { data: Buffer; width: number; height: number }[] }>`
  - `convertCover(input: Buffer): Promise<{ data: Buffer; width: number; height: number }>`
  - Both throw `ImageError` with `code: "invalid_type" | "decode_failed" | "too_many_pixels"`.

- [ ] **Step 1: Write the failing tests**
  - `detect-type`:
    - Real JPEG, PNG and WebP buffers from the fixture helper are detected.
    - `Buffer.from("hello, I am text pretending to be a jpg")` gives `null`.
    - A GIF header gives `null`.
    - An empty buffer gives `null`.
  - `convert`:
    - A 2400×3000 PNG gives 1 slice of 1600×2000, and the output starts with `RIFF` and contains `WEBP`.
    - A 800×1000 JPEG is not enlarged (800×1000).
    - A 1600×10000 PNG gives 3 slices of equal height (each ≤ 4096), and their heights add up to 10000.
    - A JPEG with EXIF orientation 6 (rotated) comes out with width and height swapped.
    - The output has no EXIF: `sharp(out).metadata()` has no `exif`.
    - A text buffer throws `invalid_type`.
    - A PNG with a valid header but a cut-off body throws `decode_failed`.
    - A PNG declared as 20000×20000 throws `too_many_pixels`, checked with `limitInputPixels`, without decoding all the pixels.
    - `convertCover` of 2000×3000 gives 600×900.
- [ ] **Step 2: Run** `pnpm test src/server/images`. Expected: FAIL.
- [ ] **Step 3: Allow sharp's build, add `sharp`, and implement.**
  - `detectImageType` runs first.
  - Then `sharp(input, { limitInputPixels: MAX_INPUT_PIXELS, failOn: "error" }).rotate()`.
  - Resize with `{ width: PAGE_MAX_WIDTH, withoutEnlargement: true }`.
  - Slice with `extract`.
  - `.webp({ quality: WEBP_QUALITY })`.
  - Map sharp's "exceeds pixel limit" error to `too_many_pixels`, and every other decode error to `decode_failed`.
- [ ] **Step 4: Run** `pnpm test`. Expected: PASS. Run `pnpm install --frozen-lockfile` in a clean shell. Expected: no ignored-builds error.
- [ ] **Step 5: Commit**
  - `feat(images): check real image type and convert pages to WebP with sharp`, with the reason for `sharp` in the body.

### Task 3: Admin access (403), shell and guard

**Files:**
- Modify: `next.config.ts` (`experimental.authInterrupts: true`)
- Modify: `src/server/auth/require.ts`: `requireAdmin()` calls `forbidden()` for a logged-in non-admin, instead of `notFound()`. The Phase 3 ruling is reversed because the Done-when line asks for 403.
- Create: `src/server/admin/action.ts` (`adminAction`, `ActionResult`)
- Create: `src/lib/admin-schemas.ts` (filled in by Tasks 4–6)
- Modify: `src/proxy.ts`. For `/admin` paths, look up the session; no session → redirect to login; not ADMIN → `new NextResponse(messages.forbidden.title, { status: 403 })`.
- Create: `src/app/forbidden.tsx` (Vietnamese)
- Create: `src/app/admin/layout.tsx` (admin header with links to titles, genres and the site), `src/app/admin/page.tsx` (placeholder list, filled in by Task 4), `src/app/admin/loading.tsx`
- Create: `src/components/admin-link.tsx`, a server component in a Suspense boundary inside `SiteHeader`, shown for ADMIN only
- Modify: `src/messages/vi.ts` (`admin`, `forbidden`)
- Modify: `test/require-auth.test.ts`
  - Every `src/app/admin/**/page.tsx` contains `requireAdmin(`.
  - Every `export` in `src/app/admin/**/actions.ts` is `export const … = adminAction(`.
  - No `export async function` appears in those files.
- Create: `e2e/admin-access.spec.ts`
- Test: `src/server/admin/action.test.ts`

**Interfaces:**
- Produces:
  - `type ActionResult<T> = { ok: true; data: T } | { ok: false; error: AdminErrorCode; fieldErrors?: Record<string, string> }`
  - `AdminErrorCode = "invalid" | "not_found" | "conflict" | "wrong_status" | "publish_requirements" | "too_many" | "storage"`
  - `adminAction<S extends z.ZodType, T>(schema: S, handler: (input: z.output<S>, user: SessionUser) => Promise<ActionResult<T>>): (first: unknown, second?: unknown) => Promise<ActionResult<T>>`.
    - It calls `requireAdmin()` before parsing.
    - It works both as a direct call (`action(input)`) and as a `useActionState` form action (`action(prevState, formData)`): when the second argument is `FormData`, that is the input.
    - `FormData` is turned into an object before parsing; a name that appears more than once becomes an array.
    - A Zod failure returns `{ ok:false, error:"invalid", fieldErrors }`.
  - `routes.admin = { home, genres, newTitle, title(id), newChapter(titleId), chapter(id), preview(id) }`
  - `READER_STATE` (existing) and a new `ADMIN_STATE = "e2e/.auth/admin.json"`, produced by a second setup test.

- [ ] **Step 1: Write the failing tests**
  - `action.test.ts`, with `next/navigation` mocked (`forbidden` throws a marker error) and `getSessionUser` mocked:
    - A READER's call throws the forbidden marker, and the handler is never called.
    - No user leads to `redirect` to login.
    - An ADMIN with bad input gets `{ok:false,error:"invalid"}`.
    - An ADMIN with good input reaches the handler with parsed values.
    - Called as `(prevState, formData)`, it parses the `FormData`, and a repeated name becomes an array.
  - `require-auth.test.ts`: the new rules. They fail until the admin files use them.
  - `e2e/admin-access.spec.ts`:
    - A READER on `/admin`, `/admin/genres` and `/admin/titles/new` gets status 403 and the Vietnamese forbidden text.
    - A logged-out visitor on `/admin` is redirected to `/login?next=%2Fadmin`.
    - An ADMIN sees the admin header.
    - The site header shows "Quản trị" for ADMIN, and not for READER.
- [ ] **Step 2: Run** `pnpm test` and `pnpm e2e --project=w1280 e2e/admin-access.spec.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** Add an `admin` setup test to `e2e/auth.setup.ts` that saves `ADMIN_STATE`.
- [ ] **Step 4: Run** both commands again. Expected: PASS. Then run `pnpm check`. Expected: PASS.
- [ ] **Step 5: Commit**
  - `feat(admin): return 403 to non-admins and add the admin shell`

### Task 4: Genres and titles admin (with cover upload)

**Files:**
- Create: `src/server/admin/genres.ts`, `src/server/admin/titles.ts` (database logic, testable)
- Create: `src/app/admin/genres/page.tsx`, `src/app/admin/genres/actions.ts`
- Create: `src/app/admin/titles/new/page.tsx`, `src/app/admin/titles/[id]/page.tsx`, `src/app/admin/titles/actions.ts`
- Create: `src/components/admin/title-form.tsx` (client), `src/components/admin/cover-upload.tsx` (client, uses `uploadFile` from Task 6's `src/lib/upload-client.ts`; build that file here and extend it in Task 6)
- Modify: `src/app/admin/page.tsx` (list of every title with its status and chapter count)
- Modify: `src/lib/admin-schemas.ts` (`genreInput`, `titleInput`, `titleIdInput`, `coverUploadInput`, `coverProcessInput`)
- Modify: `src/messages/vi.ts`
- Test: `src/server/admin/genres.db.test.ts`, `src/server/admin/titles.db.test.ts`, `src/lib/admin-schemas.test.ts`

**Interfaces:**
- Consumes: `adminAction`, `ActionResult` (Task 3); `getStorage`, `newCoverUploadKey`, `isCoverUploadKeyFor`, `coverKey` (Task 1); `convertCover`, `detectImageType` (Task 2); `slugify` (prisma/seed-data, moved to `src/lib/slug.ts` and re-exported, so app code does not import from `prisma/`).
- Produces:
  - `titleInput = { type, name (1..200), slug (slug schema, optional → slugify(name)), description (≤ 2000), genreSlugs: string[], ageRating?: AgeRating, rightsNote? (≤ 300) }`
  - `createTitle(input, db)`, `updateTitle(id, input, db)`, `setTitlePublished(id, published, db)`, `deleteTitle(id, db)`. Each returns an `ActionResult`.
    - `conflict` when the slug is taken.
    - `publish_requirements` when publishing without a non-blank rights note or an age rating. This is checked in code before the database CHECK, so the admin sees a message, not a 500.
    - `conflict` when deleting a title that has chapters or episodes.
  - Genre functions: `createGenre`, `renameGenre`, `deleteGenre`.
  - `setCover(titleId, uploadKey, db, storage)`:
    - Checks the key with `isCoverUploadKeyFor`, heads it (≤ `MAX_UPLOAD_BYTES`), gets it, converts it and puts it to `covers/<titleId>/<runId>.webp`.
    - Updates `coverKey`, then deletes the old cover and the original (best effort).
    - Runs synchronously inside the action, because it is one small image.

- [ ] **Step 1: Write the failing DB tests**
  - Titles:
    - Create with a name only gives a slugified slug and `DRAFT`.
    - A duplicate slug gives `conflict`.
    - Publishing without a rights note gives `publish_requirements`, and the row stays `DRAFT`.
    - Publishing with both fields gives `PUBLISHED` with `publishedAt` set.
    - Unpublishing gives `DRAFT`, and `publishedAt` is kept.
    - Deleting a title with a chapter gives `conflict`.
    - Updating the genres replaces the links.
  - Genres:
    - A duplicate name gives `conflict`.
    - Deleting a genre in use removes its links and keeps the titles.
  - `setCover` with the local driver in a temp dir:
    - A real PNG sets `coverKey` to a `covers/…webp` key, the public file exists, and the original is gone.
    - A text file named `.png` gives `{ ok:false, error:"invalid" }`, and `coverKey` is unchanged.
    - A key for another title gives `invalid`.
- [ ] **Step 2: Run** `pnpm test:db`. Expected: FAIL.
- [ ] **Step 3: Implement the services, actions and pages.**
  - Forms use `useActionState` and show field errors in Vietnamese.
  - The publish toggle shows the `publish_requirements` message.
  - The cover upload asks `requestCoverUpload` for a signed URL, PUTs with progress, then calls `processCover`.
- [ ] **Step 4: Run** `pnpm test`, `pnpm test:db` and `pnpm check`. Expected: PASS.
- [ ] **Step 5: Commit**
  - `feat(admin): manage genres and titles with cover upload`

### Task 5: Chapters and background processing

**Files:**
- Modify: `prisma/schema.prisma` (`Chapter.sourceKeys String[] @default([])`); create the migration `chapter_source_keys`
- Create: `src/server/admin/chapters.ts`:
  - `createChapter`, `updateChapter`, `deleteChapter`
  - `requestPageUploads`
  - `startProcessing`, `retryProcessing`
  - `setChapterPublished`
- Create: `src/server/jobs/chapter-processor.ts` (queue and `processChapter`), `src/server/jobs/recover.ts` (`failInterruptedChapters`)
- Modify: `src/instrumentation.ts` (call `failInterruptedChapters` when `NEXT_RUNTIME === "nodejs"`)
- Create: `src/lib/processing-error.ts` (`ProcessingErrorCode`, `encodeProcessingError`, `parseProcessingError`, tolerant of bad JSON)
- Modify: `src/lib/admin-schemas.ts` (`chapterInput`, `pageUploadRequest`, `processInput`)
- Test: `src/lib/processing-error.test.ts`, `src/server/admin/chapters.db.test.ts`, `src/server/jobs/chapter-processor.db.test.ts`

**Interfaces:**
- Consumes: Tasks 1–3.
- Produces:
  - `pageUploadRequest = { chapterId, files: { name: string (≤ 255), size: number (1..MAX_UPLOAD_BYTES), type: "image/jpeg"|"image/png"|"image/webp" }[] (1..MAX_UPLOADS_PER_REQUEST) }` → `{ uploads: { key, url, headers }[] }`. The sizes are what the browser says; the real check happens later.
  - `processInput = { chapterId, keys: string[] (1..MAX_PAGES_PER_CHAPTER, unique) }`
  - `startProcessing(input, deps)`:
    - Every key must pass `isUploadKeyFor(chapterId)`, or it returns `invalid` with no change.
    - A conditional update sets `status = PROCESSING, error = null, sourceKeys = keys` only `WHERE status IN (DRAFT, READY, FAILED)`. Zero rows updated gives `wrong_status`.
    - Then it calls `enqueueChapter(id)`.
  - `retryProcessing(id)` needs `FAILED` and a non-empty `sourceKeys`.
  - `processChapter(id, deps = { db, storage, now })`:
    - Heads every key (a missing one gives `missing_upload`, a too-big one gives `too_large`).
    - Gets each object, converts it 2 at a time, and puts the slices under a new `runId` with positions 1..n in source order (slices keep their order).
    - In one transaction, replaces the `Page` rows and sets `READY` with `sourceKeys = []`.
    - Afterwards, deletes the originals and the previous run's public files (best effort).
    - On any error: sets `FAILED` with the encoded error (and page), keeps the originals, and deletes the new run's public files written so far.
  - `enqueueChapter(id): void` keeps one job at a time in a FIFO, deduplicated by id, and swallows-and-logs errors (the status already says `FAILED`). `waitForIdle(): Promise<void>` is for tests.
  - `setChapterPublished(id, published)`: publishing needs `READY` (`wrong_status` otherwise) and sets `publishedAt = now`; unpublishing needs `PUBLISHED` and goes back to `READY`.
  - `failInterruptedChapters(db): Promise<number>`.

- [ ] **Step 1: Write the failing tests**
  - `processing-error`: round-trips `{code:"invalid_type",page:3}`; `parseProcessingError("{")` gives `{code:"unknown"}`; `null` gives `null`.
  - `chapters.db.test.ts`, local driver in a temp dir with generated images:
    - Create rejects a duplicate number for the same title (`conflict`).
    - Create stores `12.5` correctly.
    - `requestPageUploads` with 51 files gives `invalid`; with 3 files it gives 3 keys under `uploads/<chapterId>/`.
    - `startProcessing`:
      - A key from another chapter, `uploads/<id>/../x.png`, a duplicate key, or 301 keys each give `invalid`, and the status stays `DRAFT`.
      - It gives `wrong_status` on a `PUBLISHED` chapter.
      - Two calls in a row give `ok`, then `wrong_status`.
    - Publish on `DRAFT` gives `wrong_status`.
    - Publish on `READY` gives `PUBLISHED` with `publishedAt`, and the chapter is now visible through `getChapter` from Phase 2 once its title is published.
  - `chapter-processor.db.test.ts`:
    - 3 uploaded PNGs, one of them 1600×10000, give `READY` with 5 pages at positions 1..5, `width ≤ 1600` and heights matching the files. Each `imageKey` exists in public storage, the originals are gone, and `sourceKeys` is `[]`.
    - Running it again on the result (re-upload and process) replaces the pages, and the old run's public files are gone.
    - Page 2 being a text file named `.jpg` gives `FAILED` with `parseProcessingError(error)` = `{code:"invalid_type",page:2}`. There are no `Page` rows. The originals still exist. No public files are left from this run.
    - A missing original gives `missing_upload`.
    - A 50 KB PNG declaring 20000×20000 gives `too_many_pixels`.
    - `retryProcessing` after fixing the original (overwrite page 2 with a real PNG) gives `READY`.
    - `enqueueChapter` called twice for the same id runs once (count calls through an injected `convert` spy).
    - `failInterruptedChapters` turns 2 `PROCESSING` chapters into `FAILED` with `interrupted`, leaves a `READY` one alone, and returns 2.
- [ ] **Step 2: Run** `pnpm test` and `pnpm test:db`. Expected: FAIL.
- [ ] **Step 3: Add the migration.** Run `pnpm db:migrate --name chapter_source_keys`, then `pnpm exec prisma generate`. Then `prisma migrate diff … --exit-code` should report "No difference detected".
- [ ] **Step 4: Implement.** Run the tests again. Expected: PASS.
- [ ] **Step 5: Commit**
  - `feat(admin): add chapter processing with WebP conversion and recovery`

### Task 6: Chapter admin screens and uploader

**Files:**
- Create: `src/app/admin/titles/[id]/chapters/new/page.tsx`, `src/app/admin/chapters/[id]/page.tsx`, `src/app/admin/chapters/[id]/preview/page.tsx`, `src/app/admin/chapters/actions.ts`
- Create: `src/lib/upload-client.ts`:
  - `uploadFile(url, headers, file, onProgress): Promise<void>`, using XHR because fetch has no upload progress.
  - `runQueue(tasks, concurrency)`.
- Create: `src/lib/page-order.ts` (`naturalSortFiles`, `moveItem`)
- Create: `src/components/admin/chapter-uploader.tsx` (client), `src/components/admin/chapter-status.tsx` (shows the status and the Vietnamese error, with a Retry button), `src/components/admin/processing-refresher.tsx` (client: `router.refresh()` every 2000 ms while `PROCESSING`)
- Modify: `src/components/reader/reader.tsx`: a `mode?: "read" | "preview"` prop. Preview does not save progress and hides chapter navigation.
- Modify: `src/app/admin/page.tsx` (the "Cần xử lý" list: `FAILED` and `PROCESSING` chapters), `src/app/admin/titles/[id]/page.tsx` (chapter list with status badges)
- Modify: `e2e/prepare-database.ts`, which writes the generated fixtures to `e2e/.auth/fixtures/`:
  - 30 PNG pages named `1.png`…`30.png`, with sizes that vary
  - `fake.jpg` (text)
  - `cover.png`
- Create: `e2e/admin-comics.spec.ts`
- Test: `src/lib/page-order.test.ts`, `src/lib/upload-client.test.ts`

**Interfaces:**
- Consumes: the Task 5 services through actions:
  - `createChapterAction`, `updateChapterAction`, `deleteChapterAction`
  - `requestPageUploadsAction`
  - `startProcessingAction`, `retryProcessingAction`
  - `setChapterPublishedAction`
  - Task 4's title actions
- Produces:
  - `naturalSortFiles(files: File[]): File[]` uses `Intl.Collator(undefined, { numeric: true, sensitivity: "base" })` on `name`.
  - `moveItem<T>(list: T[], from: number, to: number): T[]`.
  - `runQueue(tasks: (() => Promise<void>)[], concurrency: number): Promise<{ failed: number[] }>`: a failure does not stop the others.
  - `UPLOAD_CONCURRENCY = 3` in `src/lib/image-limits.ts`.

- [ ] **Step 1: Write the failing unit tests**
  - `page-order`:
    - `["10.png","2.png","1.png","Page 3.jpg"]` sorts to `["1.png","2.png","Page 3.jpg","10.png"]`.
    - `moveItem([a,b,c],0,2)` gives `[b,c,a]`.
    - An out-of-range index returns the list unchanged.
  - `upload-client`:
    - `runQueue` with 5 tasks and concurrency 2 never has more than 2 running (tracked counter).
    - A rejecting task is reported in `failed` while the others finish.
- [ ] **Step 2: Write the failing `e2e/admin-comics.spec.ts`** (ADMIN state, w1280 only through `test.skip` on other projects, because the upload flow is desktop-first):
  - **Publish a 30-page chapter (Done-when):**
    1. Create a title "E2E Harbor Lights" with genre Fantasy, age rating ALL and rights note "Original work by the owner", and publish it.
    2. Add chapter 1.
    3. Pick the 30 PNGs in shuffled order. The list shows them sorted 1..30.
    4. Move file 30 to the top with the "up" button, then move it back.
    5. Wait for all progress bars to show "Đã tải lên".
    6. Click "Xử lý". The status reaches "Sẵn sàng" within 60 s.
    7. Open the preview: 30 `reader-page` elements.
    8. Publish.
    9. As a READER (a new context with `READER_STATE`), open `/titles/e2e-harbor-lights/chapters/1`: 30 pages, and the first page's `<img>` src is under `/dev-storage/public/comics/`.
  - **Fake image rejected (Done-when):**
    - Upload 2 real PNGs and `fake.jpg` as page 3, then process.
    - The status shows the Vietnamese `invalid_type` message naming page 3, and a "Thử lại" button.
    - The chapter is not visible to readers.
  - **READER blocked from actions (Done-when, Review Focus 4):**
    - As ADMIN, load `/admin/genres` and read the hidden action fields of the "create genre" form.
    - Post them with the READER's cookie (`request.post` from a READER context).
    - Expect status 403, and `/admin/genres` (as ADMIN) does not list the genre.
  - **Upload retry:**
    - `page.route` aborts the first PUT for file 2.
    - The file shows "Lỗi" and a retry button. After the retry it shows "Đã tải lên".
- [ ] **Step 3: Run** `pnpm test` and `pnpm e2e --project=w1280 e2e/admin-comics.spec.ts`. Expected: FAIL.
- [ ] **Step 4: Implement the screens and the uploader.** Uploader states per file: `queued`, `uploading` (percent), `uploaded`, `failed`.
  - "Xử lý" is enabled only when every file is `uploaded`.
  - Dragging uses `draggable` items with `onDragStart`, `onDragOver` and `onDrop`, and calls `moveItem`. Up/down buttons have Vietnamese `aria-label`s.
  - Thumbnails come from `URL.createObjectURL`, revoked on unmount.
- [ ] **Step 5: Run** the unit tests, `pnpm e2e` (all projects) and `pnpm check`. Expected: PASS. Record the time the 30-page processing took in the ledger.
- [ ] **Step 6: Commit**
  - `feat(admin): add chapter screens with direct uploads, reorder and preview`
  - `test(e2e): admin publishes a 30-page chapter and readers are blocked`

### Task 7: B2 setup guide, live check and wrap-up

**Files:**
- Create: `docs/b2-setup.md` covering:
  - The two buckets: private for originals, public for WebP files.
  - The CORS rule on the private bucket: allowed origin `APP_ORIGIN`, the S3 PUT operation (exact name checked against Backblaze's CORS docs), the `content-type` header, max age 3600.
  - Lifecycle rules: hidden versions deleted after 1 day in both buckets, and `uploads/` in the private bucket hidden after 7 days.
  - An application key limited to the two buckets (`b2_create_key` with `bucketIds`, Native API v4), with only the capabilities the app uses.
  - Each environment variable.
  - An optional CDN in front of the public bucket, and what `NEXT_PUBLIC_CDN_URL` should be with and without it.
- Modify: `PLAN.md` (tick Phase 4; note `STORAGE_DRIVER`)
- Modify: `.env.example` (comments)

- [ ] **Step 1: Write `docs/b2-setup.md`.** Read the official Backblaze pages for CORS rules, lifecycle rules and application keys first, and copy only values confirmed there.
- [ ] **Step 2: Live check with the owner's B2 account.** This needs the credentials and the buckets from the guide, and it is a paid action, so ask before running it.
  - Set `STORAGE_DRIVER=b2` and the `B2_*` values in the local `.env`, plus `NEXT_PUBLIC_CDN_URL` for the public bucket.
  - Run `pnpm dev`, log in as ADMIN, and publish a 30-page chapter from the browser.
  - Then check:
    - The originals in the private bucket are deleted.
    - The WebP files in the public bucket load from the CDN URL.
    - The reader shows the chapter.
  - Record the result in the ledger. If the owner has no account yet, mark this step **not done** and say so.
- [ ] **Step 3: Full gate.** Run `pnpm install --frozen-lockfile && pnpm check && pnpm test:db && pnpm e2e`. Expected: all exit 0.
- [ ] **Step 4: Tick `PLAN.md`** only for the tasks whose checks passed. Commit `docs: add B2 setup guide and mark Phase 4 complete`.
