# Comic and video site: design (v1, personal use)

Date: 2026-12-22. Status: draft, waiting for owner approval.

## 1. Intent

A private website for the owner's own original comics and videos, read by a few
friends, mostly on phones in Vietnam. The owner is the only person who creates
content. Friends only read and watch.

The point is a pleasant, fast reading and watching experience for a handful of
people. It is not a platform, a business or a public service.

## 2. Goals, non-goals, anti-goals

**Goals**
- Friends can browse, search, read chapters and watch videos on a phone without friction.
- The owner can upload a chapter or a video from the browser and publish it.
- Reading is smooth: no layout jumps, images load ahead, failed images can be retried.
- Provider keys never reach the browser.

**Non-goals (v1)**
- Public access, search-engine indexing, SEO, social share images.
- Member accounts, favorites, server-side history, view counts, "Popular" lists.
- Comments, payments, user uploads, mobile apps, recommendations.
- Report form and takedown workflow (all content is the owner's).
- Speed tests on specific Vietnamese ISPs. The owner checks on their own phone.

**Anti-goals** (failure even if it technically works)
- A friend can change or delete content.
- The site shows up in Google or is readable without logging in.
- The architecture needs more than one app plus a database to run.
- Costs grow without notice (video bandwidth especially).

## 3. Access model

> Replaced in part on 2026-12-25: each friend gets a personal `READER` account and
> progress is copied to the server. See `2026-12-25-personal-accounts-design.md`.

Two accounts, created by a command (no default password):
- `ADMIN`: the owner. Full access, including `/admin`.
- `READER`: one shared account the owner gives to friends. Read and watch only.

The whole site sits behind login. Email and password, hashed, httpOnly secure
cookie session, login rate limit, CSRF protection on every state-changing
request. Pages send `noindex` and `robots.txt` disallows everything.
Every admin route and action checks the session and the `ADMIN` role on the
server. Hiding buttons in the UI is not enough.

Reading and watching progress is stored in the browser (localStorage), so each
friend keeps their own history even though they share one account.

## 4. Approaches considered

| | Approach | Trade-off |
|---|---|---|
| A | Keep the original stack: Next.js + NestJS + pg-boss worker + PostgreSQL | Matches the old CLAUDE.md and scales later, but three processes to run for a few readers |
| **B (chosen)** | **Next.js only** with route handlers and server actions, Prisma, PostgreSQL, B2, Bunny, image conversion with `sharp` on the server | One app, one deploy. No durable job queue, so a failed conversion needs a retry button |
| C | B on Vercel plus a hosted database | No server to manage, but serverless time limits break converting 30 images |

The owner chose B. Reasons: few readers, one operator, simplest thing that keeps
the quality bar.

## 5. Architecture

```text
Browser ──> Next.js (pages, server actions, route handlers) ──> PostgreSQL
   │                         │
   │                         ├── signs uploads, converts images (sharp), talks to Bunny API
   ├── images ──> CDN domain ──> B2 public bucket
   ├── video ───> Bunny Stream player (restricted to our domain)
   └── admin upload ──> B2 private bucket / Bunny Stream (direct from browser)
```

Provider code stays behind `StorageService` (B2) and `VideoService` (Bunny)
so either can be replaced. These live on the server only. No `NEXT_PUBLIC_`
variable holds a secret.

**Comic upload**
1. Admin picks images. The server returns short-lived signed PUT URLs.
2. The browser uploads originals straight to the private bucket.
3. Admin presses "Process". The server checks each object's real size and file
   type (magic bytes, not the extension), then converts to WebP, reads width
   and height, and writes to the public bucket.
4. Chapter becomes `READY`. Admin previews, then publishes.

Processing runs in the background inside the Node process and updates the
chapter status. It is idempotent: running it again on the same chapter is safe.
If the process restarts mid-job, chapters stuck in `PROCESSING` are shown in
admin with a "Retry" button, and a startup check marks them `FAILED` so nothing
looks stuck forever. Errors are visible on the admin screen.

**Video upload**
1. Server creates the video in Bunny and returns a signed resumable (TUS) upload.
2. Browser uploads straight to Bunny.
3. Bunny's webhook is only a signal: the server then fetches the real status
   from Bunny's API and saves it. A "Refresh status" button and a periodic
   in-process check cover a missed webhook.
4. Admin publishes when `READY`.

## 6. Data model

| Table | Main fields |
|---|---|
| `User` | email (unique), passwordHash, displayName, role (`ADMIN`, `READER`) |
| `Title` | type (`COMIC`, `VIDEO`), name, slug (unique), description, coverKey, ageRating, rightsNote, status, publishedAt |
| `Genre`, `TitleGenre` | name, slug, many-to-many link |
| `Chapter` | titleId, number (decimal), name, status, error, publishedAt; unique (titleId, number) |
| `Page` | chapterId, position, imageKey, width, height; unique (chapterId, position) |
| `Category` | name, slug; one per video title (`Title.categoryId`) |
| `Video` | titleId (unique), bunnyVideoId, durationSec, status, error; the one file of a video title |

Removed from the old plan: `Favorite`, `Progress`, `ViewDaily`.

- Status: `DRAFT` → `PROCESSING` → `READY` → `PUBLISHED`, or `FAILED` with a message.
- Object keys are stored, never full URLs. URLs are built from environment variables.
- `Chapter.number` is decimal (10.5 exists). Page width and height are saved to avoid layout jumps.
- Titles are in English. Search is a case-insensitive substring match on `name`
  (`ILIKE`), indexed with `pg_trgm`. Accent-insensitive matching is not built;
  a normalized `searchText` column can be added if Vietnamese titles appear.
- `rightsNote` stays because the content rules require it. For this site it is a
  short line such as "Original work by the owner". A title cannot be published without it and an age rating.

## 7. Phases

Same working rules as before: one phase at a time, list files first, tick a task
only after its check passes, show real lint, type check and test output, stop for approval.

0. **Foundation:** pnpm workspace is no longer needed; a single Next.js app,
   Docker Compose with PostgreSQL, lint, strict TypeScript, Vitest, environment
   validation at startup, CI for lint, type check and tests. Done when one
   command starts everything and `/health` returns OK.
1. **Design:** two home page designs with placeholder data, owner chooses, then
   tokens and shared components. Keeps the dark cinema direction, Vietnamese
   fonts tested with "Truyện Đặc Sắc Hữu Nghị", 360/768/1280 px, loading, empty
   and error states.
2. **Data and catalog:** Prisma schema, migrations, original seed data,
   queries for lists, title by slug, chapter with pages, case-insensitive
   search, cursor pagination. Done when searching "lantern" finds "Lantern Street" and
   draft content never appears in reader pages.
3. **Login and reader:** the two accounts, login, CSRF, rate limit, home, browse,
   search, comic details, vertical reader with lazy loading and preloading,
   chapter navigation, image width setting, retry for failed images, local
   progress. Done when a 60-page chapter scrolls without layout jumps on
   simulated 4G and logged-out visitors get redirected to login.
4. **Admin comics:** titles, genres, chapters, B2 signed upload with progress,
   retry and reorder, B2 setup guide (CORS, lifecycle rule, key limited to the
   two buckets), validation and WebP conversion. Done when the owner publishes
   a 30-page chapter from the browser, a `READER` gets 403 on admin actions, and
   a fake image is rejected.
5. **Video:** `VideoService`, signed upload, webhook plus status refresh, video
   pages with the Bunny player restricted to our domain. Done when an upload
   becomes `READY` without manual work, even if the webhook is missed.
6. **Launch:** production Dockerfile and deployment guide, security headers,
   rate limits, structured logs, database backup and one tested restore,
   Playwright tests (log in, read a chapter, search, admin publishes a chapter),
   one-page terms and contact, usage alerts for B2 and Bunny where available.
   Done when tests pass, the restore works and the owner reads on their own phone
   with acceptable speed.

## 8. Environment variables

`DATABASE_URL`, `SESSION_SECRET`, `APP_ORIGIN`, `B2_ENDPOINT`, `B2_REGION`,
`B2_KEY_ID`, `B2_APPLICATION_KEY`, `B2_PRIVATE_BUCKET`, `B2_PUBLIC_BUCKET`,
`CDN_URL`, `BUNNY_LIBRARY_ID`, `BUNNY_API_KEY`, `BUNNY_WEBHOOK_SECRET`.
Only `CDN_URL` is exposed to the browser (as `NEXT_PUBLIC_CDN_URL`); it holds no secret.
All empty in `.env.example`, validated at startup.

## 9. Constraints carried over

- TypeScript strict, no `any` without a comment. Zod for all input validation.
- All UI text is English in one messages file (changed from Vietnamese on 2026-12-25). Code, comments, commits in English.
- No scrapers, no imports from other sites, original placeholder seed data.
- No explicit sexual content. No secrets in git. No new dependency without a stated reason.
- Hosting: one VPS with Docker (owner's call later). Images go through a CDN
  (for example Cloudflare). Video is never sent through the regular CDN; it stays on Bunny.

## 10. Changes needed in the existing project files

- `CLAUDE.md`: replace the Stack table (remove NestJS, pg-boss, pnpm workspaces),
  the Structure block (single Next.js app, no `apps/api`, no `packages/shared`),
  and "Validate with schemas in `packages/shared`" (Zod schemas live in the app).
  Remove the rule that says the API is where admin checks live; they live in server actions and route handlers.
- `PLAN.md`: rewrite sections 1 to 5 and 7 to match this document.
- `PROMPTS.md`: replace "API" wording; otherwise unchanged.

## 11. Left to the builder

Folder layout inside the Next.js app, choice of password hashing library and
session library (state the reason for each), exact `sharp` settings (WebP
quality, max width), the number of pages preloaded in the reader, the
visual design (Phase 1 is a choice for the owner), and test tooling details.

## 12. Calls I made (not yet confirmed by the owner)

- Drop favorites, server history and view counts (a shared account would mix them).
- One shared `READER` account, whole site behind login, noindex.
- Background processing in the Node process with a retry button, instead of a queue.
- A VPS with Docker for hosting; domain and provider not chosen.
- Keep the dark cinema UI direction from the old plan.
