# Phase 5: Video Implementation Plan

> **Changed:** videos are no longer episodes of a series. The `Episode` parts of
> Tasks 2, 4 and 5 were replaced by
> [2026-12-22-standalone-videos.md](2026-12-22-standalone-videos.md). Task 6 still applies.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The owner uploads an episode from `/admin`, it becomes `READY` without manual work even if every webhook is missed, and logged-in friends watch it in Bunny's player on our domain only.

**Architecture:**
- **Provider:** all video code sits behind one server-only `VideoService` with two drivers.
  - `bunny` talks to the Bunny Stream API.
  - `local` is a small fake for development and tests: it accepts resumable uploads and "encodes" for 3 seconds. It refuses to start in production.
- **Upload flow:**
  1. A server action creates the video at the provider and returns signed upload headers. The API key stays on the server.
  2. The browser uploads straight to the provider with the resumable TUS protocol.
  3. `syncEpisode()` asks the provider for the real status and saves it. It is the **only** code that moves an episode out of `DRAFT` or `PROCESSING`.
- **Three triggers, one function:** the webhook, the "Refresh status" button and a check every 60 seconds all call `syncEpisode()`. Losing any of them only costs time.
- **Playback:** the watch page checks the session, then renders Bunny's iframe with a token that expires.

**Tech Stack:** Next.js 16.5.3, Prisma 7.10.1, `tus-js-client` 4.3.1 (new), Zod 4, Vitest 5, Playwright 1.66.1.

**Spec:** `docs/superpowers/specs/2026-12-22-comic-video-site-design.md` sections 3, 5 (Video upload), 6 and 7 (Phase 5). Task list source: `PLAN.md` Phase 5.

## Global Constraints

- **New dependency** (reason goes in the commit body): `tus-js-client`, MIT. Bunny accepts browser uploads only over TUS, because its plain PUT needs the secret API key. Bunny's docs recommend this client. Nothing else is added.
- **No migration:** `Episode` already has `bunnyVideoId`, `durationSec`, `status` and `error`.
- **Work on a branch** named `phase-5-video`. Do not push or merge without the owner's approval.
- **UI:** Vietnamese text in `src/messages/vi.ts`, Tailwind only, no inline styles.
- **Every admin action** uses `adminAction(schema, handler)`. Every admin page calls `requireAdmin()`.
- **Tests** never call Bunny. The `bunny` driver is tested with a fake `fetch`, and against real Bunny only in Task 6.
- **Do not run two e2e runs at once:** they share the test database and port 3200.
- `pnpm check`, `pnpm test:db` and `pnpm e2e` stay green.

**Facts from Bunny's docs (read 2026-12-22):**

| Topic | Fact | Source |
|---|---|---|
| API | `https://video.bunnycdn.com/library/{libraryId}/videos[/{videoId}]`, header `AccessKey` | [HTTP API](https://bunny.net/docs/stream/http-api.md) |
| API `status` | 0 Created, 1 Uploaded, 2 Processing, 3 Transcoding, 4 Finished, 5 Error, 6 UploadFailed, 7 JitSegmenting, 8 JitPlaylistsCreated | [Get Video](https://bunny.net/docs/api-reference/stream/manage-videos/get-video.md) |
| Webhook `Status` | A **different** list: 3 is Finished, 4 is "one resolution finished", 5 is Failed. Never map it. | [Webhooks](https://bunny.net/docs/stream/webhooks.md) |
| Webhook signature | `X-BunnyStream-Signature`: lowercase hex HMAC-SHA256 of the raw body, keyed with the library's **Read-Only API key** | same |
| Webhook retries | On timeout, 408, 429 and 5xx, for about 4 hours. Other 4xx are dropped. | same |
| TUS | `https://video.bunnycdn.com/tusupload`, headers `AuthorizationSignature`, `AuthorizationExpire` (Unix seconds), `LibraryId`, `VideoId` | [TUS uploads](https://bunny.net/docs/stream/tus-resumable-uploads.md) |
| TUS signature | `SHA256(libraryId + apiKey + expire + videoId)`, lowercase hex, no separators | same |
| TUS resume | Until the signature expires or about 48 idle hours. Only a video still waiting for its file (status 0) may be signed again. | same |
| Embed | `https://player.mediadelivery.net/embed/{libraryId}/{videoId}`, option `rememberPosition` | [Embedding](https://bunny.net/docs/stream/embedding.md) |
| Embed token | `token = SHA256(tokenKey + videoId + expires)` in hex, plus `expires` (Unix seconds). The token key is not the API key. | [Token authentication](https://bunny.net/docs/stream/token-authentication.md) |
| Allowed domains | Matched against the iframe request's `Referer`. The iframe needs `referrerpolicy="strict-origin-when-cross-origin"`. | [Security](https://bunny.net/docs/stream/security-options.md) |

**Not documented, so checked live in Task 6:** CORS on the TUS endpoint, whether Allowed Domains accepts `localhost`, whether `rememberPosition` works inside the iframe on the owner's phone.

**Decisions made by this plan (owner may override):**
- **Environment:**
  - `VIDEO_DRIVER=local|bunny`. `local` is the default outside production; production requires `bunny`.
  - `BUNNY_WEBHOOK_SECRET` holds the library's Read-Only API key, since that is what signs webhooks.
  - `BUNNY_TOKEN_KEY` is new: the "Token authentication key".
  - `VIDEO_RECHECK_SECONDS` is optional, default 60. e2e uses 1.
- **Domain restriction uses two locks:** Allowed Domains (set in the dashboard) and a signed token that lasts 6 hours. A `Referer` alone can be faked; the token means a copied link stops working.
- **Statuses:**
  - `DRAFT`: no file yet, or the upload is still running.
  - `PROCESSING`: the provider has the file.
  - `READY`: the provider says Finished (API status 4), so every resolution is done.
  - `FAILED`: `Episode.error` holds one of `encode_failed`, `upload_failed`, `missing`, `timeout`.
- **Limits:** a file is at most 20 GB. An upload signature lasts 24 hours. An unused video is deleted at the provider after 48 hours. An episode still `PROCESSING` after 24 hours becomes `FAILED` (`timeout`); "Refresh status" can still recover it.
- **Replacing a video** is allowed in `DRAFT`, `READY` and `FAILED`. A `PUBLISHED` episode must be unpublished first, like chapters.
- **Resume position** is left to Bunny's `rememberPosition`. Our localStorage saves only which episode was opened, so there is no Player.js code.
- **Quality cap:** 360p, 480p and 720p, set in the dashboard, to limit cost for phone viewers.

## Review Focus

1. **A forged webhook** (wrong, missing or short signature) must get 401 with no provider call and no database read. Task 3.
2. **A replayed or misleading webhook** ("Finished" for a video still encoding) must not make an episode `READY`; only the provider's API decides. Task 3.
3. **A late answer about an old video** must not overwrite an episode whose video was replaced meanwhile. Task 2.
4. **Pressing upload twice** must not leave an orphan video that costs storage. Task 2.
5. **No secret in the browser:** the API key, Read-Only key and token key never appear in HTML, action results or URLs. Tasks 1 and 5.
6. **Hidden episodes:** a logged-out visitor, or a READER opening an unpublished episode, must never receive an embed URL. Task 5.

## File Structure

```text
src/server/video/types.ts            VideoService, VideoInfo, VideoError
src/server/video/bunny-driver.ts     Bunny Stream API, signatures, webhook check
src/server/video/local-driver.ts     Fake provider for dev and tests (state in .dev-video/)
src/server/video/index.ts            getVideoService(), chosen by VIDEO_DRIVER
src/server/admin/episodes.ts         Create, update, delete, publish, prepare upload
src/server/jobs/episode-sync.ts      syncEpisode, recheckEpisodes, startEpisodeRecheck
src/app/api/bunny-webhook/route.ts   Signed webhook
src/app/dev-video/...                Fake TUS endpoint and player (development only)
src/app/admin/episodes/...           Episode page and actions
src/app/(site)/titles/[slug]/episodes/[number]/page.tsx   Watch page
src/lib/video-upload.ts              tus-js-client wrapper (browser)
src/lib/video-error.ts               Error codes stored in Episode.error
docs/bunny-setup.md                  Owner's guide
```

---

### Task 1: VideoService (Bunny and local drivers)

**Files:**
- Create: `src/server/video/{types,bunny-driver,local-driver,index}.ts`, `src/lib/video-error.ts`, `src/lib/video-limits.ts`
- Create: `src/app/dev-video/upload/route.ts` (POST), `src/app/dev-video/upload/[id]/route.ts` (HEAD, PATCH), `src/app/dev-video/player/[id]/route.ts` (GET)
- Modify: `src/lib/env-schema.ts`, `.env.example`, `.gitignore` (`/.dev-video/`), `src/proxy.ts` (matcher: add `dev-video`), `test/require-auth.test.ts` (three public dev routes), `vitest.config.mts` and `playwright.config.ts` (`VIDEO_DRIVER: "local"`), `.github/workflows/ci.yml`
- Test: `src/server/video/bunny-driver.test.ts`, `src/server/video/local-driver.test.ts`, `src/app/dev-video/upload/route.test.ts`, `src/lib/env-schema.test.ts`

**Interfaces:**
- Consumes: `signDevUpload`, `verifyDevUpload` from `src/server/storage/dev-signature.ts`.
- Produces:
  ```ts
  // src/lib/video-error.ts
  export const VIDEO_ERROR_CODES = ["encode_failed", "upload_failed", "missing", "timeout"] as const;
  export type VideoErrorCode = (typeof VIDEO_ERROR_CODES)[number];
  /** Reads Episode.error; null stays null, anything unknown becomes "encode_failed". */
  export function parseVideoError(raw: string | null): VideoErrorCode | null;

  // src/lib/video-limits.ts
  export const MAX_VIDEO_BYTES = 20 * 1024 ** 3;
  export const UPLOAD_SIGNATURE_SECONDS = 24 * 60 * 60;
  export const EMBED_TOKEN_SECONDS = 6 * 60 * 60;
  export const UNUSED_VIDEO_MS = 48 * 60 * 60 * 1000;
  export const PROCESSING_LIMIT_MS = 24 * 60 * 60 * 1000;

  // src/server/video/types.ts
  export type VideoInfo =
    | { state: "waiting" | "processing" }
    | { state: "ready"; durationSec: number }
    | { state: "failed"; code: "encode_failed" | "upload_failed" };
  export type SignedVideoUpload = { endpoint: string; headers: Record<string, string> };
  export interface VideoService {
    create(title: string): Promise<string>; // the provider's video id
    signUpload(videoId: string, now?: Date): SignedVideoUpload;
    get(videoId: string): Promise<VideoInfo | null>; // null: no such video
    delete(videoId: string): Promise<void>; // a missing video is not an error
    embedUrl(videoId: string, now?: Date): string;
    /** The video id from an authentic webhook, or null when it is not authentic. */
    readWebhook(rawBody: string, headers: Headers): { videoId: string } | null;
  }
  export class VideoError extends Error {} // network trouble or a refused request
  ```
  - `createBunnyDriver(config: { libraryId; apiKey; webhookSecret; tokenKey }, fetchImpl = fetch, { retryDelayMs = 500 } = {})`
  - `createLocalVideoDriver({ rootDir, baseUrl, secret, encodeMs = 3000 })`
  - `getVideoService(): VideoService`

- [ ] **Step 1: Write the failing tests.** Core of `bunny-driver.test.ts`:
  ```ts
  const CONFIG = { libraryId: "123", apiKey: "API-KEY", webhookSecret: "READ-ONLY", tokenKey: "TOKEN-KEY" };
  const NOW = new Date("2026-01-01T00:00:00Z");
  const sha = (text: string) => createHash("sha256").update(text).digest("hex");

  it("signs an upload without exposing the key", () => {
    const { endpoint, headers } = createBunnyDriver(CONFIG).signUpload("vid", NOW);
    const expire = String(NOW.getTime() / 1000 + 86400);
    expect(endpoint).toBe("https://video.bunnycdn.com/tusupload");
    expect(headers).toEqual({
      AuthorizationSignature: sha(`123API-KEY${expire}vid`),
      AuthorizationExpire: expire,
      LibraryId: "123",
      VideoId: "vid",
    });
  });

  it.each([
    [0, { state: "waiting" }],
    [1, { state: "processing" }],
    [2, { state: "processing" }],
    [3, { state: "processing" }],
    [4, { state: "ready", durationSec: 90 }],
    [5, { state: "failed", code: "encode_failed" }],
    [6, { state: "failed", code: "upload_failed" }],
    [7, { state: "processing" }],
    [8, { state: "processing" }],
    [99, { state: "processing" }],
  ])("maps API status %i", async (status, expected) => {
    const fake = async () => Response.json({ guid: "vid", status, length: 90 });
    expect(await createBunnyDriver(CONFIG, fake as typeof fetch).get("vid")).toEqual(expected);
  });
  ```
  Also cover:
  - `create` posts `{ title }` with the `AccessKey` header and returns `guid`.
  - `get` gives `null` on 404. `delete` accepts 404.
  - A 503 and a network error are retried, 3 attempts in all, then throw `VideoError`. A 401 is not retried. `create` is **never** retried, because a repeat could make a second video.
  - `embedUrl` contains `token=sha("TOKEN-KEYvid" + expires)`, `expires` 6 hours ahead and `rememberPosition=true`, and none of the three secrets.
  - `readWebhook` accepts a correct HMAC. It gives `null` for a changed body, a missing header, a short signature, non-JSON with a valid signature, and another `VideoLibraryId`.
  - `env-schema`: `VIDEO_DRIVER=bunny` without `BUNNY_TOKEN_KEY` fails and names it; production with `local` fails; `VIDEO_RECHECK_SECONDS=0` fails.
  - `local-driver`: `waiting`, then `processing` once all bytes arrive, then `ready` after `encodeMs`; a file named `fail.mp4` ends `failed`; ids containing `..` or `/` are refused.
  - The dev upload route: 401 for a bad or expired signature, 409 for a wrong offset, 404 in production.
- [ ] **Step 2: Run** `pnpm test`. Expected: FAIL, modules missing.
- [ ] **Step 3: Implement the Bunny driver.** The parts that are easy to get wrong:
  ```ts
  const API = "https://video.bunnycdn.com";
  const PLAYER = "https://player.mediadelivery.net";
  const sha256 = (text: string) => createHash("sha256").update(text).digest("hex");
  const unixSeconds = (date: Date) => Math.floor(date.getTime() / 1000);

  /** API statuses. The webhook uses the same numbers for other things. */
  function toInfo(status: number, length: number): VideoInfo {
    if (status === 0) return { state: "waiting" };
    if (status === 4) return { state: "ready", durationSec: length };
    if (status === 5) return { state: "failed", code: "encode_failed" };
    if (status === 6) return { state: "failed", code: "upload_failed" };
    return { state: "processing" }; // 1, 2, 3, the JIT steps and any future value
  }

  embedUrl(videoId, now = new Date()) {
    const expires = unixSeconds(now) + EMBED_TOKEN_SECONDS;
    const url = new URL(`${PLAYER}/embed/${config.libraryId}/${encodeURIComponent(videoId)}`);
    url.searchParams.set("token", sha256(`${config.tokenKey}${videoId}${expires}`));
    url.searchParams.set("expires", String(expires));
    url.searchParams.set("rememberPosition", "true");
    return url.toString();
  }

  readWebhook(rawBody, headers) {
    const given = Buffer.from(headers.get("x-bunnystream-signature") ?? "", "utf8");
    const expected = Buffer.from(
      createHmac("sha256", config.webhookSecret).update(rawBody).digest("hex"),
      "utf8",
    );
    if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
    const event = webhookBody.safeParse(parseJson(rawBody)); // parseJson: undefined when invalid
    if (!event.success || String(event.data.VideoLibraryId) !== config.libraryId) return null;
    return { videoId: event.data.VideoGuid };
  }
  ```
  `webhookBody` is `z.object({ VideoLibraryId: z.number(), VideoGuid: z.string().min(1) })`. Each request gets a 30-second timeout. API answers are parsed with Zod too.
- [ ] **Step 4: Implement the local driver and dev routes.**
  - State is one JSON file per video in `.dev-video/<id>.json`: `{ title, size, offset, finishedAt }`. It is on disk because route handlers and actions may load separate copies of a module. Bytes are counted and thrown away.
  - TUS subset: POST with `Upload-Length` answers 201 with `Location`; HEAD answers `Upload-Offset` and `Upload-Length`; PATCH answers 204 with the new `Upload-Offset`. All send `Tus-Resumable: 1.0.0`.
  - `embedUrl` is `/dev-video/player/<id>`, a plain HTML page showing the id.
  - All three routes answer 404 unless `NODE_ENV=development` and the driver is `local`.
- [ ] **Step 5: Run** `pnpm check`. Expected: PASS.
- [ ] **Step 6: Commit** `feat(video): add VideoService with Bunny and local drivers`

### Task 2: Episode services, sync and periodic recheck

**Files:**
- Create: `src/server/admin/episodes.ts`, `src/server/jobs/episode-sync.ts`
- Modify: `src/lib/admin-schemas.ts` (`episodeInput`, `updateEpisodeInput`), `src/instrumentation.ts`
- Test: `src/server/admin/episodes.db.test.ts`, `src/server/jobs/episode-sync.db.test.ts`, `src/lib/admin-schemas.test.ts`

**Interfaces:**
- Consumes: `VideoService`, `VideoErrorCode` and the limits from Task 1; `ActionResult`; `isNotFound`, `isUniqueViolation` from `src/server/admin/genres.ts`.
- Produces:
  ```ts
  // number is a whole number from 1 to 99999
  type EpisodeInput = { titleId: string; number: number; name?: string };
  getAdminEpisode(id, db)
  createEpisode(input: EpisodeInput, db): Promise<ActionResult<{ id: string }>>
  updateEpisode(input: { id; number; name? }, db): Promise<ActionResult<{ id: string }>>
  deleteEpisode(id, db, video): Promise<ActionResult<{ titleId: string }>>
  setEpisodePublished({ id, published }, db, now?): Promise<ActionResult<null>>
  prepareEpisodeUpload(id, db, video): Promise<ActionResult<{ videoId: string } & SignedVideoUpload>>

  syncEpisode(id, { db, video, now? }): Promise<ContentStatus | null> // null: no episode or no video
  syncEpisodeByVideoId(videoId, deps): Promise<ContentStatus | null>
  recheckEpisodes(deps): Promise<void>
  startEpisodeRecheck(deps, seconds: number): () => void // returns stop
  ```

- [ ] **Step 1: Write the failing DB tests** with an in-memory fake `VideoService` whose `get` result each test sets.
  - `createEpisode`: a COMIC title gives `not_found`; a duplicate number gives `conflict` with `fieldErrors.number = "taken"`.
  - `prepareEpisodeUpload`:
    - The first call creates one video and stores its id; the status stays `DRAFT`.
    - A second call while the provider says `waiting` signs the **same** video, so an upload can resume.
    - On `READY` or `FAILED` it creates a new video, resets to `DRAFT` and deletes the old video.
    - `PUBLISHED` and `PROCESSING` give `wrong_status`, and no video is created.
    - Two calls at the same time (`Promise.all`) leave exactly one video at the provider, and its id is the stored one.
    - A `VideoError` gives `storage`, and the row is unchanged.
  - `syncEpisode`:
    - `processing` gives `PROCESSING`; `ready` gives `READY` with `durationSec`; `failed` gives `FAILED` with the code; a missing video gives `FAILED` with `missing`.
    - `waiting` leaves `DRAFT` alone. After 48 hours it deletes the video and clears `bunnyVideoId`.
    - `PROCESSING` for more than 24 hours becomes `FAILED` with `timeout`.
    - `FAILED` goes to `READY` when the provider now says `ready`.
    - `READY` and `PUBLISHED` rows never change, and the provider is not called.
    - **Replaced video:** the fake's `get` swaps `bunnyVideoId` in the database before answering `ready`. The row keeps the new id and stays `DRAFT`.
    - A `VideoError` propagates and the row is unchanged.
  - `recheckEpisodes`: checks `DRAFT` and `PROCESSING` rows that have a video, skips `FAILED`, and goes on when one episode throws.
  - `startEpisodeRecheck`, with fake timers: a slow run is not started twice, and `stop()` ends it.
- [ ] **Step 2: Run** `pnpm test:db`. Expected: FAIL.
- [ ] **Step 3: Implement `episode-sync.ts`.** The core:
  ```ts
  const SYNCABLE = ["DRAFT", "PROCESSING", "FAILED"] as const;

  export async function syncEpisode(id: string, deps: SyncDeps): Promise<ContentStatus | null> {
    const { db, video, now = () => new Date() } = deps;
    const episode = await db.episode.findUnique({ where: { id } });
    if (!episode?.bunnyVideoId) return null;
    const { bunnyVideoId, status } = episode;
    if (status === "READY" || status === "PUBLISHED") return status;

    const info = await video.get(bunnyVideoId);
    const age = now().getTime() - episode.updatedAt.getTime();

    if (info?.state === "waiting") {
      if (status !== "DRAFT" || age < UNUSED_VIDEO_MS) return status;
      await db.episode.updateMany({
        where: { id, bunnyVideoId, status },
        data: { bunnyVideoId: null },
      });
      await deleteVideoQuietly(video, bunnyVideoId);
      return status;
    }

    const next = decide(info, status, age);
    // Write only on a change: updatedAt then says how long the status has lasted.
    if (next.status === status) return status;
    // Matching on the video id drops an answer about a video replaced meanwhile.
    const changed = await db.episode.updateMany({
      where: { id, bunnyVideoId, status: { in: [...SYNCABLE] } },
      data: next,
    });
    return changed.count > 0 ? next.status : status;
  }

  function decide(info: Exclude<VideoInfo, { state: "waiting" }> | null, status: ContentStatus, age: number) {
    const failed = (error: VideoErrorCode) => ({ status: "FAILED" as const, error });
    if (!info) return failed("missing");
    if (info.state === "ready") {
      return { status: "READY" as const, error: null, durationSec: info.durationSec };
    }
    if (info.state === "failed") return failed(info.code);
    return status === "PROCESSING" && age > PROCESSING_LIMIT_MS
      ? failed("timeout")
      : { status: "PROCESSING" as const, error: null };
  }
  ```
  `waiting` cannot reach `decide`; add the `else` narrowing TypeScript asks for rather than a cast. `deleteVideoQuietly` logs and ignores errors, like `deleteQuietly` for storage; export it for `episodes.ts`.
- [ ] **Step 4: Implement `prepareEpisodeUpload`.** Create at the provider first, then claim the row on the value read before. The loser of a race deletes its own video:
  ```ts
  const videoId = await video.create(`${episode.title.name} - ${episode.number}`);
  const claimed = await db.episode.updateMany({
    where: { id, bunnyVideoId: episode.bunnyVideoId, status: episode.status },
    data: { bunnyVideoId: videoId, status: "DRAFT", error: null, durationSec: null },
  });
  if (claimed.count === 0) {
    await deleteVideoQuietly(video, videoId);
    return { ok: false, error: "wrong_status" };
  }
  if (episode.bunnyVideoId) await deleteVideoQuietly(video, episode.bunnyVideoId);
  return { ok: true, data: { videoId, ...video.signUpload(videoId) } };
  ```
  Wrap the claim in `try/catch` so a database error also deletes the new video before rethrowing.
- [ ] **Step 5: Start the recheck in `src/instrumentation.ts`**, after the chapter recovery, with `env.VIDEO_RECHECK_SECONDS`. The timer uses `setInterval(...).unref()` and a `running` flag. A failing tick is logged and never stops the server.
- [ ] **Step 6: Run** `pnpm test:db` and `pnpm check`. Expected: PASS.
- [ ] **Step 7: Commit** `feat(video): sync episode status from the provider and recheck stuck ones`

### Task 3: Webhook endpoint

**Files:**
- Create: `src/app/api/bunny-webhook/route.ts`
- Modify: `src/proxy.ts` (matcher: add `api/bunny-webhook`, since Bunny sends no session cookie), `test/require-auth.test.ts` (public route, signature-checked)
- Test: `src/app/api/bunny-webhook/route.test.ts`

**Interfaces:**
- Consumes: `getVideoService().readWebhook`, `syncEpisodeByVideoId`.
- Produces: `POST /api/bunny-webhook`.

- [ ] **Step 1: Write the failing tests** with `getVideoService` and `syncEpisodeByVideoId` mocked:

  | Request | Answer | Sync called |
  |---|---|---|
  | Bad or missing signature | 401 | no |
  | Body over 64 KB | 413 | no |
  | Valid, known video | 200 | once, with the video id only |
  | Valid, unknown video | 200, so Bunny stops retrying | once |
  | Valid, but the provider's API fails | 503, so Bunny retries | once |

- [ ] **Step 2: Run** `pnpm test src/app/api`. Expected: FAIL.
- [ ] **Step 3: Implement:**
  ```ts
  const MAX_BODY_BYTES = 64 * 1024;

  /**
   * Bunny calls this when a video changes. Public on purpose: the signature is
   * the check. The payload is only a signal; the status comes from Bunny's API.
   */
  export async function POST(request: Request): Promise<Response> {
    if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY_BYTES) {
      return new Response(null, { status: 413 });
    }
    const rawBody = await request.text();
    if (Buffer.byteLength(rawBody) > MAX_BODY_BYTES) {
      return new Response(null, { status: 413 });
    }
    const video = getVideoService();
    const event = video.readWebhook(rawBody, request.headers);
    if (!event) return new Response(null, { status: 401 });
    try {
      await syncEpisodeByVideoId(event.videoId, { db, video });
      return new Response(null, { status: 200 });
    } catch (error) {
      console.error("Webhook sync failed", error);
      return new Response(null, { status: 503 });
    }
  }
  ```
- [ ] **Step 4: Run** `pnpm check`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(video): accept signed Bunny webhooks as a signal to sync`

### Task 4: Episode admin screens and resumable uploader

**Files:**
- Create: `src/lib/video-upload.ts`, `src/components/admin/episode-uploader.tsx`, `src/components/admin/episode-status.tsx`, `src/components/video-player.tsx`
- Create: `src/app/admin/episodes/actions.ts`, `src/app/admin/episodes/[id]/{page,loading}.tsx`, `src/app/admin/titles/[id]/episodes/new/{page,loading}.tsx`
- Rename: `src/components/admin/chapter-form.tsx` → `numbered-form.tsx` (`NumberedForm`, new props `labels: { number; name; taken; create }` and `step: "1" | "0.01"`); `chapter-actions.tsx` → `content-actions.tsx` (`ContentActions`, same props). Both serve chapters and episodes.
- Modify: `src/app/admin/titles/[id]/page.tsx` (episode list for a VIDEO), `src/app/admin/page.tsx` ("Cần xử lý" also lists episodes), `src/server/admin/titles.ts` (`getAdminTitle` includes episodes), `src/server/admin/episodes.ts` (`listAttentionEpisodes`), `src/components/admin/cover-upload.tsx` (`wide` prop: 16:9 for a VIDEO), `src/lib/routes.ts`, `src/messages/vi.ts`, `package.json`
- Create: `e2e/admin-video.spec.ts`; Modify: `playwright.config.ts` (it runs in the `admin-comics` project, renamed `admin-content`), `e2e/prepare-database.ts` (fixtures `clip.mp4` of 1 MB and `fail.mp4`)

**Interfaces:**
- Consumes: Task 2 services.
- Produces:
  - `routes.admin.newEpisode(titleId)`, `routes.admin.episode(id)`
  - Actions: `createEpisodeAction`, `updateEpisodeAction`, `deleteEpisodeAction`, `setEpisodePublishedAction`, `prepareEpisodeUploadAction`, `refreshEpisodeAction`
  - `uploadVideo(file: File, signed: { videoId: string; endpoint: string; headers: Record<string, string> }, onProgress: (percent: number) => void): { done: Promise<void>; pause: () => void }`
  - `<VideoPlayer src title />`

- [ ] **Step 1: Write the failing `e2e/admin-video.spec.ts`:**
  - **Becomes READY with no webhook (Done-when):** create and publish a VIDEO title, add episode 1, pick `clip.mp4`. Without pressing anything else, the badge reaches "Sẵn sàng" within 30 seconds and the preview player shows. The local driver never sends webhooks, so this proves the recheck.
  - **Browser closed after the upload:** close the page as soon as the last PATCH is answered, wait, then open the episode in a new page. It is "Sẵn sàng".
  - **Failed encode:** `fail.mp4` shows the Vietnamese `encode_failed` text, and a new upload is possible.
  - **Resume:** abort the first PATCH with `page.route`. The upload shows "Lỗi" or retries by itself, and it finishes without a second video being created (count POSTs to `/dev-video/upload`).
  - **READER** gets 403 on `/admin/episodes/x`.
- [ ] **Step 2: Run** `pnpm e2e --project=admin-content`. Expected: the new spec FAILS.
- [ ] **Step 3: Add `tus-js-client` 4.3.1 and write `video-upload.ts`:**
  ```ts
  import { Upload } from "tus-js-client";

  export function uploadVideo(file: File, signed: SignedUpload, onProgress: (percent: number) => void) {
    let upload!: Upload;
    const done = new Promise<void>((resolve, reject) => {
      upload = new Upload(file, {
        endpoint: signed.endpoint,
        headers: signed.headers,
        metadata: { filetype: file.type, title: file.name },
        retryDelays: [0, 3000, 5000, 10000, 20000, 60000],
        // A stored upload belongs to one video, so the video id is part of the key.
        fingerprint: async () =>
          ["os-video", signed.videoId, file.name, file.size, file.lastModified].join("|"),
        removeFingerprintOnSuccess: true,
        onProgress: (sent, total) => onProgress(Math.floor((sent / total) * 100)),
        onSuccess: () => resolve(),
        onError: reject,
      });
    });
    void upload.findPreviousUploads().then((previous) => {
      if (previous[0]) upload.resumeFromPreviousUpload(previous[0]);
      upload.start();
    });
    return { done, pause: () => void upload.abort() };
  }
  ```
- [ ] **Step 4: Build the screens.**
  - **Uploader:** one file, `accept="video/*"`, at most `MAX_VIDEO_BYTES`. It shows a percentage, "Tạm dừng" and "Tiếp tục"; continuing asks for a fresh signature. While uploading, a `beforeunload` handler warns before leaving. On success it calls `refreshEpisodeAction`, then `router.refresh()`.
  - **Status:** the `ProcessingRefresher` from Phase 4 runs while `PROCESSING`. The "Làm mới trạng thái" button shows for any unpublished episode with a video. `FAILED` shows the Vietnamese text of `parseVideoError`.
  - **Preview:** the page passes `embedUrl` to `VideoPlayer` only for `READY` and `PUBLISHED`.
  - **`VideoPlayer`:**
    ```tsx
    <iframe
      src={src}
      title={title}
      loading="lazy"
      allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
      allowFullScreen
      referrerPolicy="strict-origin-when-cross-origin"
      className="aspect-video w-full rounded-md bg-black"
    />
    ```
- [ ] **Step 5: Run** `pnpm check` and `pnpm e2e`. Expected: PASS, including the chapter tests that use the renamed components.
- [ ] **Step 6: Commit**
  - `refactor(admin): share the numbered form and publish actions`
  - `feat(admin): add episode screens with resumable video upload` (with the reason for `tus-js-client`)

### Task 5: Watch page and progress

**Files:**
- Create: `src/app/(site)/titles/[slug]/episodes/[number]/{page,loading}.tsx`, `src/components/save-watch-progress.tsx`
- Modify: `src/server/catalog/queries.ts` (`getEpisode`), `src/lib/catalog-schemas.ts` (`episodeRefInput`, `EpisodeToWatch`), `src/lib/routes.ts` (`episode(slug, number)`), `src/components/chapter-list.tsx` (episodes become links with their duration; remove the `videoSoon` text), `src/components/resume-button.tsx` (videos too), `src/components/continue-row.tsx`, `src/lib/reading-progress.ts` (comment only), `src/messages/vi.ts`, `prisma/seed-core.ts` (`bunnyVideoId: "seed-<slug>-<number>"`, `durationSec: 60`)
- Create: `src/lib/format-duration.ts`
- Test: `src/lib/format-duration.test.ts`, the existing query DB tests, `e2e/watch.spec.ts`, `e2e/title.spec.ts` ("a video lists its episodes without links" now expects links)

**Interfaces:**
- Produces:
  ```ts
  type EpisodeToWatch = {
    titleSlug: string; titleName: string; number: number; name: string | null;
    videoId: string; prevNumber: number | null; nextNumber: number | null;
  };
  getEpisode(input: { titleSlug: string; number: string }): Promise<EpisodeToWatch | null>
  formatDuration(seconds: number): string // 65 → "1:05", 3725 → "1:02:05"
  ```

- [ ] **Step 1: Write the failing tests.**
  - `getEpisode`: `null` for an unpublished episode, an unpublished title and an episode without a video. Previous and next skip hidden episodes. `"1.5"` and `"abc"` throw a `ZodError`.
  - `e2e/watch.spec.ts`, all three widths:
    - A READER opens an episode from the title page and sees the iframe, with no horizontal scroll.
    - Next and previous work.
    - Home then shows the video in the continue row, and its link goes to that episode.
    - A logged-out visitor goes to login.
    - A `READY` but unpublished episode shows the Vietnamese 404, and the HTML has no `/dev-video/player/` URL.
- [ ] **Step 2: Run** the tests. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - The page calls `requireUser(path)` first, then `getEpisode`, and only then `getVideoService().embedUrl(videoId)`. Do not cache the page: the token expires.
  - Progress reuses `ProgressEntry`: `type: "VIDEO"`, `chapterNumber` is the episode number, `page` is 1. `SaveWatchProgress` is a client component that writes it once when the page opens.
  - `ContinueRow` and `ResumeButton` choose `routes.episode` or `routes.chapter` by type. The row's heading becomes "Tiếp tục".
- [ ] **Step 4: Run** `pnpm check`, `pnpm test:db` and `pnpm e2e`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(video): add the watch page with episode navigation and resume`

### Task 6: Bunny guide, live check and wrap-up

**Files:**
- Create: `docs/bunny-setup.md`
- Modify: `PLAN.md`, `.env.example`

- [ ] **Step 1: Write `docs/bunny-setup.md`:**
  - Create a Stream library and find each key: library id, API key, Read-Only API key (for `BUNNY_WEBHOOK_SECRET`), token authentication key (for `BUNNY_TOKEN_KEY`).
  - Encoding: enable only 360p, 480p and 720p; free encoding; JIT, Early-Play and MP4 fallback off. Early-Play exposes the original file publicly.
  - Security: Allowed Domains (the bare domain, no `https://`), token authentication on, "Block Direct URL File Access" on.
  - Webhook URL `https://<domain>/api/bunny-webhook`. It cannot reach `localhost`; the 60-second recheck covers that.
  - Costs, read on 2026-12-22 from [Bunny's pricing page](https://bunny.net/docs/stream/pricing.md): storage $0.01/GB per month, delivery in Asia $0.03/GB on the Standard tier, free standard encoding, $1 minimum per month. Where to watch usage.
- [ ] **Step 2: Live check. This may cost money and needs the owner's Bunny account, so ask first.** Use a short clip the owner provides or a generated test pattern, with the `_test` database.
  - Upload from the browser at `http://localhost:3000`: this checks CORS on the TUS endpoint.
  - With no webhook reachable, the episode becomes `READY` by itself. Record how long it took.
  - The player works from our page. The bare embed URL without a token is refused, and so is an expired token.
  - The iframe on a page from another origin is refused.
  - Interrupt an upload, reload, choose the same file: it resumes.
  - The owner plays it on their phone, leaves and returns: the position is remembered.
  - Delete the episode and confirm the video is gone from the library.
  - The webhook itself needs a public address. Mark it **not checked live** until Phase 6 unless the owner provides a tunnel.
- [ ] **Step 3: Full gate:** `pnpm install --frozen-lockfile && pnpm check && pnpm test:db && pnpm e2e`. Expected: all exit 0.
- [ ] **Step 4: Independent review** of the whole branch against "Review Focus". Reproduce each finding with a test before fixing it.
- [ ] **Step 5: Tick `PLAN.md`** only for what passed, and commit `docs: add Bunny setup guide and mark Phase 5 progress`. Stop and wait for the owner before merging or pushing.

---

## Coverage of PLAN.md Phase 5

| PLAN.md item | Task |
|---|---|
| `VideoService`: create, signed upload, get status, delete | 1 |
| Webhook endpoint | 3 |
| "Refresh status" button | 4 |
| Periodic recheck of videos stuck in `PROCESSING` | 2 |
| Video details and watch pages with the Bunny player | 5 |
| Restrict playback to our domain | 1 (token), 6 (Allowed Domains) |
| Done when: `READY` without manual work, even if the webhook is missed | 4 (e2e), 6 (live) |
