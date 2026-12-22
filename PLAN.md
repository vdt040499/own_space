# Plan: comic and video website

Full design: `docs/superpowers/specs/2026-12-22-comic-video-site-design.md` (approved 2026-12-22).

## 1. Scope

A private site for the owner's own comics and videos, read by a few friends.

**Version 1 includes**
- Reader side (behind login): home, browse, search, comic details, chapter reader, video details, video playback
- Access: one `ADMIN` account (owner) and one shared `READER` account for friends
- Admin: manage titles, upload chapters and videos, publish and unpublish
- Reading and watching progress saved in the browser

**Not in version 1:** public access and SEO, member accounts, favorites, server-side history, view counts and "Popular" lists, comments, payments, user uploads, mobile apps, recommendations, report form, ISP speed tests.

**Confirmed decisions**
- [x] Only the admin uploads content.
- [x] Everything requires login; the site is not indexed by search engines.
- [x] The site language is Vietnamese only.
- [x] One Next.js app, no separate API or job queue.
- [ ] Hosting: one VPS with Docker. Provider and domain not chosen yet.

## 2. Architecture

```text
Browser ──> Next.js (pages, server actions, route handlers) ──> PostgreSQL
   │                         │
   │                         ├── signs uploads, converts images (sharp), talks to Bunny API
   ├── images ──> CDN domain ──> B2 public bucket
   ├── video ───> Bunny Stream player (restricted to our domain)
   └── admin upload ──> B2 private bucket / Bunny Stream (direct from browser)
```

**Comic upload**
1. The admin selects images. The server returns short-lived signed upload URLs.
2. The browser uploads the originals to the private bucket.
3. The admin presses "Process". The server checks each file's real size and type, then creates WebP files, saves width and height, and writes them to the public bucket.
4. The chapter becomes `READY`. The admin previews it, then publishes.

Processing runs in the background in the Node process and is safe to run again. Chapters stuck in `PROCESSING` after a restart are marked `FAILED` and show a "Retry" button in admin.

**Video upload**
1. The server creates a video in Bunny Stream and returns a signed resumable upload.
2. The browser uploads directly to Bunny.
3. Bunny sends a webhook. The server fetches the real status from Bunny and saves it. A "Refresh status" button and a periodic check cover a missed webhook.
4. The admin publishes the video when it is `READY`.

## 3. Data model

| Table | Main fields |
|---|---|
| `User` | email (unique), passwordHash, displayName, role (`ADMIN`, `READER`) |
| `Title` | type (`COMIC`, `VIDEO`), name, slug (unique), description, coverKey, ageRating, rightsNote, status, searchText, publishedAt |
| `Genre`, `TitleGenre` | name, slug, many-to-many link |
| `Chapter` | titleId, number (decimal), name, status, error, publishedAt; unique (titleId, number) |
| `Page` | chapterId, position, imageKey, width, height; unique (chapterId, position) |
| `Episode` | titleId, number, name, bunnyVideoId, durationSec, status, error, publishedAt; unique (titleId, number) |

**Status:** `DRAFT` → `PROCESSING` → `READY` → `PUBLISHED`, or `FAILED` with an error message.

**Notes**
- `Chapter.number` is a decimal because chapters such as 10.5 exist.
- Page width and height are saved so the reader can reserve space and avoid layout jumps.
- `searchText` stores the name in lowercase without Vietnamese accents. Index it with `pg_trgm`.
- Object keys are stored, never full URLs.

## 4. UI direction

Mood: a dark cinema with bright cover art. The covers bring the color and the interface stays quiet.

- Dark background, one bright accent color, clear text contrast (WCAG AA)
- One display font and one body font. Both must support Vietnamese accents: test with "Truyện Đặc Sắc Hữu Nghị".
- Home: a large featured title, then rows for "Continue" (from browser history) and "New"
- Covers use a fixed 2:3 ratio. Video thumbnails use 16:9.
- Motion is short and has a purpose. Respect `prefers-reduced-motion`.
- Reader: controls hide while reading and return with one tap
- Mobile first: check at 360 px, 768 px and 1280 px
- Every page has loading, empty and error states

## 5. Phases

### Phase 0: Foundation
- [x] Create one Next.js app with strict TypeScript
- [x] Add Docker Compose with PostgreSQL for local development
- [x] Add linting, formatting and a Vitest setup
- [x] Add environment validation that fails at startup when a value is missing
- [x] Add a CI workflow for lint, type check and tests

**Done when:** one command starts everything, `/health` returns OK, and CI commands pass locally.

### Phase 1: Design
- [x] Build two different home page designs with placeholder data (owner chose A from sketches on 2026-12-22; B not built)
- [x] **Stop. I choose one.** (A "Rạp chiếu")
- [x] Turn the chosen design into tokens (color, type, spacing, radius)
- [x] Build shared components: header, mobile navigation, cover card, content row, badges, skeletons

**Done when:** the chosen home page looks right at all three widths with keyboard focus visible.

### Phase 2: Data and catalog
- [ ] Write the Prisma schema, migrations and original seed data
- [ ] Implement `normalizeVietnamese()` (I will write this one) and its tests
- [ ] Queries: list with filters, title by slug, chapter with pages, search
- [ ] Use cursor pagination for lists

**Done when:** searching "dac sac" finds "Đặc Sắc", and draft content never appears in reader pages.

### Phase 3: Login and reader
- [ ] Email and password login, password hashing, httpOnly secure cookies, login rate limit
- [ ] Protection against CSRF on requests that change data
- [ ] A command that creates the `ADMIN` and `READER` accounts (no default password)
- [ ] Home, browse, search and comic details pages with real data
- [ ] `noindex` headers and a `robots.txt` that disallows everything
- [ ] Vertical reader with lazy loading and preloading of the next few pages
- [ ] Next and previous chapter, chapter list, keyboard shortcuts, image width setting
- [ ] Retry button for images that fail to load
- [ ] Save progress in the browser

**Done when:** a 60-page chapter scrolls without layout jumps on a simulated 4G connection, and a logged-out visitor is redirected to login.

### Phase 4: Admin comics
- [ ] Admin screens for titles, genres and chapters, with the `ADMIN` check on every action
- [ ] B2 upload with signed PUT URLs, progress, retry and drag-to-reorder
- [ ] B2 setup guide: CORS rules for browser uploads, lifecycle rule for old file versions, app key limited to the two buckets
- [ ] Image validation (real size and type) and WebP conversion with `sharp`
- [ ] "Retry" for failed chapters and an error message on the admin screen

**Done when:** the owner publishes a 30-page chapter from the browser, a `READER` gets 403 on admin actions, and a fake image file is rejected.

### Phase 5: Video
- [ ] `VideoService`: create, signed upload, get status, delete
- [ ] Webhook endpoint, "Refresh status" button and a periodic recheck of videos stuck in `PROCESSING`
- [ ] Video details and watch pages with the Bunny embedded player
- [ ] Restrict playback to our domain

**Done when:** an uploaded video becomes `READY` without manual work, even if the webhook is missed.

### Phase 6: Launch
- [ ] Production Dockerfile and a deployment guide
- [ ] Security headers, rate limits and structured logs
- [ ] Database backup, plus one tested restore
- [ ] Playwright tests: log in, read a chapter, search, publish a chapter
- [ ] One short page for terms and contact
- [ ] Usage caps or alerts for B2 and Bunny, where available

**Done when:** all tests pass, the restore works, and the owner has read a chapter and watched a video on their own phone at acceptable speed.

## 6. Environment variables

```bash
DATABASE_URL=
SESSION_SECRET=
APP_ORIGIN=
B2_ENDPOINT=
B2_REGION=
B2_KEY_ID=
B2_APPLICATION_KEY=
B2_PRIVATE_BUCKET=
B2_PUBLIC_BUCKET=
BUNNY_LIBRARY_ID=
BUNNY_API_KEY=
BUNNY_WEBHOOK_SECRET=
NEXT_PUBLIC_CDN_URL=
```

Only `NEXT_PUBLIC_CDN_URL` reaches the browser, and it holds no secret.

**Backblaze B2 notes**
- B2 has no Asian region. Use US West and serve images through a CDN (for example, Cloudflare).
- Downloads are free up to 3x the average stored data, or through partner CDNs.
- Do not send video through Cloudflare's regular CDN. Videos stay on Bunny Stream.
- Check the B2 S3-compatible API docs before building uploads.

## 7. Main risks

| Risk | Response |
|---|---|
| Video delivery cost grows quickly | Limit the maximum quality, check usage weekly, set alerts |
| Slow loading on Vietnamese networks | Owner tests on their own phone in Phase 3; keep providers replaceable |
| Image processing fails halfway | Processing is safe to run again; errors and a Retry button show in admin |
| Shared `READER` login leaks | Change its password; it can only read, so nothing can be changed or deleted |
| No durable job queue | Stuck chapters are marked `FAILED` on startup and can be retried |
