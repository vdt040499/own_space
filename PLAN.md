# Plan: comic and video website

Full design: `docs/superpowers/specs/2026-12-22-comic-video-site-design.md` (approved 2026-12-22).

## 1. Scope

A private site for the owner's own comics, videos and photo albums, read by a few friends.

**Version 1 includes**
- Reader side (behind login): home, browse, search, comic details, chapter reader, video details, video playback
- Access: one `ADMIN` account (owner) and one `READER` account per friend (Phase 9; one shared account until then)
- Admin: manage titles, upload chapters and videos, publish and unpublish
- Photo albums (added on 2026-12-25, Phase 8)
- Reading and watching progress saved in the browser, and copied to the server for personal accounts (Phase 9)
- Drafts sent from the owner's desktop app (Phase 10)

**Not in version 1:** public access and SEO, public sign-up, favorites, view counts and "Popular" lists, comments, payments, user uploads, mobile apps, recommendations, report form, ISP speed tests.

**Confirmed decisions**
- [x] Only the admin uploads content.
- [x] Everything requires login; the site is not indexed by search engines.
- [x] The site language is English only (owner's decision on 2026-12-25; it was Vietnamese before).
- [x] One Next.js app, no separate API or job queue.
- [x] Hosting: one VPS with Docker (Vultr, Singapore).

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

**Photo upload (albums)**
Like comics, but there is no "Process" button: each photo is its own background job as soon as it is uploaded, so one bad file does not hold up the others. A photo becomes a large and a small WebP file, without its metadata.

**Video upload**
1. The server creates a video in Bunny Stream and returns a signed resumable upload.
2. The browser uploads directly to Bunny.
3. Bunny sends a webhook. The server fetches the real status from Bunny and saves it. A "Refresh status" button and a periodic check cover a missed webhook.
4. The admin publishes the video when it is `READY`.

## 3. Data model

| Table | Main fields |
|---|---|
| `User` | email (unique), passwordHash, displayName, role (`ADMIN`, `READER`), blockedAt, shared |
| `Progress` | userId, titleId, chapterNumber, page, pageCount, viewedAt; one row per user and title |
| `Title` | type (`COMIC`, `VIDEO`, `ALBUM`), name, slug (unique), description, coverKey, ageRating, rightsNote, status, publishedAt |
| `Genre`, `TitleGenre` | name, slug, many-to-many link |
| `Chapter` | titleId, number (decimal), name, status, error, publishedAt; unique (titleId, number) |
| `Page` | chapterId, position, imageKey, width, height; unique (chapterId, position) |
| `Category` | name, slug; one per video title (`Title.categoryId`) |
| `Video` | titleId (unique), bunnyVideoId, durationSec, status, error; the one file of a video title |
| `Photo` | titleId, position, status, error, sourceKey, imageKey, thumbKey, width, height; the photos of an album |

**Status:** `DRAFT` → `PROCESSING` → `READY` → `PUBLISHED`, or `FAILED` with an error message.

**Notes**
- `Chapter.number` is a decimal because chapters such as 10.5 exist.
- Page width and height are saved so the reader can reserve space and avoid layout jumps.
- Titles are in English. Search is a case-insensitive substring match on `name` (`ILIKE`), indexed with `pg_trgm`. Accent-insensitive matching is not built.
- Object keys are stored, never full URLs.

## 4. UI direction

Mood: a dark cinema with bright cover art. The covers bring the color, and the page moves with the reader's finger (see `docs/superpowers/specs/2026-12-29-lively-cinema-design.md`).

- Dark background, one bright accent color, clear text contrast (WCAG AA)
- One display font and one body font. Both must support Vietnamese accents: test with "Truyện Đặc Sắc Hữu Nghị".
- Home: a banner with up to 5 titles, then rows for "Recently viewed" (from browser history), "New comics", "New videos" and "New albums"
- Covers use a fixed 2:3 ratio. Video thumbnails use 16:9. A list with both uses 16:9 frames for all (see `docs/superpowers/specs/2026-12-25-ui-refresh-design.md`).
- Motion lives in one part of `src/app/globals.css` and follows the rules in section 4 of that design. With `prefers-reduced-motion` nothing moves.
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
- [x] Write the Prisma schema, migrations and original seed data
- [x] Queries: list with filters, title by slug, chapter with pages, search
- [x] Use cursor pagination for lists

**Done when:** searching "lantern" in any letter case finds "Lantern Street", and draft content never appears in reader pages.

### Phase 3: Login and reader
- [x] Email and password login, password hashing, httpOnly secure cookies, login rate limit
- [x] Protection against CSRF on requests that change data
- [x] A command that creates the `ADMIN` and `READER` accounts (no default password)
- [x] Home, browse, search and comic details pages with real data
- [x] `noindex` headers and a `robots.txt` that disallows everything
- [x] Vertical reader with lazy loading and preloading of the next few pages
- [x] Next and previous chapter, chapter list, keyboard shortcuts, image width setting
- [x] Retry button for images that fail to load
- [x] Save progress in the browser

**Done when (verified 2026-12-22):** a 60-page chapter scrolls without layout jumps on a simulated 4G connection, and a logged-out visitor is redirected to login.

Notes:
- Layout shift was measured on the 60-page chapter under Chrome DevTools "Fast 4G" emulation in Playwright: CLS = 0 (budget 0.01). This is emulation on a desktop browser; the owner still tests on their own phone.
- Login is custom (scrypt password hashes, database sessions, no auth library). Failed logins are limited per email+IP (5 per 15 minutes) and per email (20 per 15 minutes).
- Seed images are served by a development-only route (`/dev-images`); real images come in Phase 4.

#### First accounts

Create the owner's account once per database. The command asks for the password (twice, hidden) and never takes it from the command line. Use 12 or more characters.

```bash
pnpm user:upsert --role ADMIN --email <owner email> --name <name>
```

Friends' accounts are added on the admin People page (Phase 9).

Running it again for the same email changes the password and signs that user out everywhere. On a production server add `--allow-production`.

### Phase 4: Admin comics
- [x] Admin screens for titles, genres and chapters, with the `ADMIN` check on every action
- [x] B2 upload with signed PUT URLs, progress, retry and drag-to-reorder
- [x] B2 setup guide: CORS rules for browser uploads, lifecycle rule for old file versions, app key limited to the two buckets
- [x] Image validation (real size and type) and WebP conversion with `sharp`
- [x] "Retry" for failed chapters and an error message on the admin screen

**Done when:** the owner publishes a 30-page chapter from the browser, a `READER` gets 403 on admin actions, and a fake image file is rejected.

Checked with the `local` storage driver (`e2e/admin-comics.spec.ts`) and, on 2026-12-22, from the browser against real B2 with a 41-page chapter (`docs/b2-setup.md` section 7). `STORAGE_DRIVER` is `local` by default outside production; production requires `b2`. Before going live: add the site's origin to the CORS rule and set the lifecycle rules.

### Phase 5: Video
- [x] `VideoService`: create, signed upload, get status, delete
- [x] Webhook endpoint, "Refresh status" button and a periodic recheck of videos stuck in `PROCESSING`
- [x] Video pages with the Bunny embedded player, one file per video
- [x] Video categories, tag filters and similar-video suggestions
- [x] Restrict playback to our domain

**Done when (verified 2026-12-23):** an uploaded video becomes `READY` without manual work, even if the webhook is missed.

Checked with the `local` video driver in tests, and on 2026-12-23 from the browser against real Bunny Stream (`docs/bunny-setup.md` section 7):
- A 1-hour video uploaded with the network cut once and one pause and resume. It continued from where it stopped, and Bunny holds one video for the title.
- Bunny cannot reach `localhost`, so no webhook arrived. The 60-second recheck still moved it to `READY` without any button.
- Playback works in Chrome. A changed, expired or missing token is refused, and so is a valid token sent from another domain.
- Still to do after deploying (Phase 6): a webhook arriving, the player refused on a real other domain, viewing on the owner's phone, then removing `localhost` from Allowed domains.

### Phase 6: Launch
**Status 2026-12-25:** done. The site is live on its domain and the checks in `docs/deploy-notes.md` section 6 (in Vietnamese) passed. Two housekeeping items for the owner stay open there (6.8); neither affects the running site.

- [x] Production Dockerfile and a deployment guide
- [x] Security headers, rate limits and structured logs
- [x] Database backup, plus one tested restore
- [x] Playwright tests: log in, read a chapter, search, publish a chapter
- [x] One short page for terms and contact
- [x] Usage caps or alerts for B2 and Bunny, where available

**Done when:** all tests pass, the restore works, and the owner has read a chapter and watched a video on their own phone at acceptable speed.

### Phase 7: UI refresh
Design: `docs/superpowers/specs/2026-12-25-ui-refresh-design.md`.

- [x] English text on every page
- [x] "Recently viewed" shows real covers, in one frame shape for comics and videos
- [x] New home page, cards, browse, title, video and login pages
- [x] New admin layout, library, title and chapter pages

**Done when:** unit, database and e2e tests pass, and every page looks right at 360, 768 and 1280 px.

### Phase 8: Photo albums
Design: `docs/superpowers/specs/2026-12-25-photo-albums-design.md`.

- [x] `ALBUM` titles, the `Photo` table and an additive migration
- [x] Upload, background conversion, retry and recovery of photos
- [x] Admin: photo grid with order, cover, delete, and the publishing rule
- [x] Albums page, album page with justified rows, and the full-screen viewer
- [x] Albums on home, in Browse, Search and "Recently viewed"
- [x] Sample albums, and unit, database and e2e tests

**Done when (verified 2026-12-25):** all tests pass, and the album pages look right at 360, 768 and 1280 px.

Notes:
- Checked with the `local` storage driver and drawn sample photos. Still to do: an upload of real phone photos to real B2, and swipe and pinch zoom on the owner's phone.
- The next deployment needs `prisma migrate deploy` (see `docs/deploy.md`). The migration only adds things.

### Phase 9: Personal accounts
Design: `docs/superpowers/specs/2026-12-25-personal-accounts-design.md`.
Plan: `docs/superpowers/plans/2026-12-25-phase-9-personal-accounts.md`.

- [x] Accounts can be blocked, and today's `READER` accounts are marked as shared
- [x] Admin People page: add, new password, block, delete
- [x] Account page: change the password, log out
- [x] Progress table and the route that merges histories
- [x] The browser keeps history per account and copies it to the server
- [x] Unit, database and e2e tests, and the steps for moving friends over

**Done when (verified 2026-12-25 in the test browser, not on the live site):** a friend's account added from a phone reads a chapter on one device and continues on another, blocking it ends access on the next request, and all tests pass.

Notes:
- 822 unit and database tests and 311 e2e tests pass, and the production build works. Run the e2e suite in parts with `--workers=2`: all at once it used up the memory and disk of the owner's computer.
- Still to do by the owner after deploying: add a friend from a real phone, continue on a second device, then follow "Moving friends to their own accounts" in `docs/deploy.md`.
- The next deployment needs `prisma migrate deploy`, which `deploy/update.sh` runs. The migration only adds things.

### After phase 9: Logo and favicon
Design: `docs/superpowers/specs/2026-12-25-logo-design.md`.

- [x] Logo in the header, on the login page and in the admin menu
- [x] Browser tab icon, and home screen icons for iPhone and Android

Notes:
- After changing the logo or the theme colours, run `pnpm icons` and commit the files it draws.
- Still to do by the owner after deploying: add the site to the home screen of a real phone and look at the icon.

### Phase 10: Import from the owner's desktop app
- [x] Owner-only titles: never published, images in the private bucket, shown to the ADMIN only
- [x] Taking the mark off moves the images to the public bucket; publishing stays a step of its own
- [x] Codes that connect the owner's apps, shown once and revocable
- [x] Import API: create a draft, upload its file, ask for its state. Nothing else

**Before deploying:**
- [x] The tested restore of Phase 6, and a fresh backup: the migrations change the live database
- [x] New lifecycle rules on the private bucket (`docs/b2-setup.md` section 4). With the old rule the images of owner-only titles disappear after 8 days

**Done when:** `e2e/admin-import.spec.ts` passes, and on the live site a draft sent from the app is visible to the owner and a `READER` gets 403 for its images.

### Phase 11: Photo review
Design: `docs/superpowers/specs/2026-12-26-photo-review-design.md`.
Plan: `docs/superpowers/plans/2026-12-26-phase-11-photo-review.md`.

- [x] Move a photo to another album on the server
- [x] Look through an album's photos full screen on its edit page
- [x] Move, cover and delete from the full-screen view
- [x] Database, unit and e2e tests

**Done when (verified 2026-12-26 in the test browser, not on the live site):** all tests pass, and the full-screen view looks right at 360, 768 and 1280 px.

Notes:
- After merging Phase 10: 619 unit tests, 319 database tests and the e2e suite pass (306 tests over three widths, 20 for admin content).
- A photo only moves between two "Only me" albums or two albums without that mark. Their images are in different buckets.
- Checked with the `local` storage driver and drawn photos. Still to do by the owner after deploying: open an album on a real phone, swipe and zoom in the full-screen view, and move one photo.
- This phase has no migration and no new environment variable. The steps "Before deploying" of Phase 10 still apply.

### Phase 12: Downloads
Design: `docs/superpowers/specs/2026-12-26-downloads-design.md`.
Plan: `docs/superpowers/plans/2026-12-26-phase-12-downloads.md`.

- [x] A download permission for each account, off until the owner turns it on; the `ADMIN` always may
- [x] Download one photo, or a whole album as a ZIP file
- [x] Download a video as an MP4 file from Bunny
- [x] Buttons for accounts that may download, on the reader and admin pages
- [x] Unit, database and e2e tests, and the guides for Bunny and deploying

**Done when (verified 2026-12-26 in the test browser, not on the live site):** all tests pass, and a friend with the permission downloads a photo, an album and a video, while one without it is refused.

Notes:
- 645 unit tests, 343 database tests and the e2e suite pass (315 tests over three widths, 21 for admin content), and the production build works.
- Checked with the `local` storage and video drivers. The code that reads MP4 files from Bunny was only tested with made-up answers, so try it on the live site first.
- The next deployment needs `prisma migrate deploy`, which `deploy/update.sh` runs. The migration only adds a column.
- Still to do by the owner after deploying: turn on MP4 fallback at Bunny (`docs/bunny-setup.md` section 3), allow downloads for the friends who should have it, then try a photo, an album and a video on a real iPhone and Android phone, also from the home screen icon.

### Phase 13: Deletion
Design: `docs/superpowers/specs/2026-12-26-deletion-design.md`.
Plan: `docs/superpowers/plans/2026-12-26-phase-13-deletion.md`.

- [x] Delete a comic with all its chapters in one step, after a question that says how many go with it
- [x] Keep a list of files to delete, and retry every minute until each file is gone
- [x] Every place that deletes files on B2 or videos on Bunny uses the list
- [x] The delete buttons work only once the page can ask, and the admin home mentions files that stay for over an hour
- [x] Unit, database and e2e tests, and the guide for deploying

**Done when (verified 2026-12-26):** all tests pass, a comic goes with its chapters and files, and files that storage could not delete go on a later try. The retry was tested with the `local` drivers only.

Notes:
- 647 unit tests, 368 database tests and the e2e suite pass (321 tests over three widths, 22 for admin content), and the production build works.
- Deployed on 2026-12-26. The owner deleted a comic, an album and a video on the live site, and their files were gone from B2 and Bunny. B2 keeps a hidden version for about a day.
- Files left behind before this phase are only in the logs and are not cleaned up.

### Phase 14: Choosing and framing a cover
Design: `docs/superpowers/specs/2026-12-26-cover-editor-design.md`.

- [x] Drag and zoom a picture in the cover's shape before saving; the server cuts out that part
- [x] Go back to Bunny's thumbnail, or one of its other stills, at any time
- [x] Choose any second of a video with an MP4 file, with its frame on screen
- [x] Unit, database and e2e tests, and the Bunny guide
- [ ] Owner: try a real MP4 file from Bunny on the live site, on a computer and an iPhone

Notes:
- 661 unit tests, 369 database tests and the e2e suite pass, and the production build works. In the full e2e run the four `admin-video` tests needed a retry while the computer was very busy; all 25 admin tests then passed without retries.
- No migration and no new dependency. Reading Bunny's stills was tried with a real video; a frame from a real MP4 file was not, since that video has none.

### Phase 15: Editing album photos
Design: `docs/superpowers/specs/2026-12-28-photo-editor-design.md`.
Plan: `docs/superpowers/plans/2026-12-28-phase-15-photo-editor.md`.

- [x] Crop, turn, mirror and straighten a photo from the full-screen view on the album's edit page
- [x] Brightness, contrast, saturation, warmth, clarity and sharpness, and filters that set them
- [x] Beauty filters: smoother skin, glow and a rosy tone, each shown on the photo and with a strength
- [x] Filters in five groups: beauty, colours, film, classic and artistic
- [x] Change an edit later, or go back to the photo from before it
- [x] Unit, database and e2e tests
- [ ] Owner: edit a real photo on the live site, on a computer and a phone

Notes:
- Lint, types, 723 unit tests and 383 database tests pass, the production build works, and the whole e2e suite passes in one run without a retry (321 tests over three widths, 27 for admin content, 2 logins; two workers, 5.8 minutes).
- On a laptop, keep the computer awake during the e2e suite (`caffeinate -d -i`): an earlier run, during which the computer went to sleep, failed two tests and retried five. One of the five, a login, came before the sleep, while a second dev server was running.
- The Filters and Adjust tabs were looked at on screen at 360, 768 and 1280 px. At 360 px the fifth group was almost out of sight, so "Natural colours" became "Colours"; the phone test now checks this.
- Checked with the `local` storage driver and drawn pictures, not on the live site. The beauty filters have not been tried on a real face yet; their values are in `FILTERS` in `src/lib/photo-edit.ts`.
- An edited photo keeps its large file from before the edit in the private bucket, so it takes a little more storage. Edits start from that file, at most 2048 px, not from the upload.
- Clarity and sharpness help a soft or hazy photo. They cannot repair one that is out of focus.
- The next deployment needs `prisma migrate deploy`, which `deploy/update.sh` runs. The migration only adds two columns. No new dependency and no new environment variable.

### Phase 16: Automatic deployment
Design: `docs/superpowers/specs/2026-12-28-auto-deploy-design.md`.
Plan: `docs/superpowers/plans/2026-12-28-phase-16-auto-deploy.md`.

- [x] `deploy/update.sh` takes one given commit, runs once at a time and removes old images
- [x] `deploy/remote-update.sh`: the only thing the deploy key can start, with its output kept on the VPS
- [x] A `deploy` job in CI, off until the variable `AUTO_DEPLOY` is `on`
- [x] Tests that run both scripts, and the guide
- [x] Owner: set it up (`docs/deploy.md` section 8)
- [ ] Owner: see one push to `main` build and reach the live site: the `deploy` job ends with `deployed`

Notes:
- `pnpm check` passes with 744 unit tests, 21 of them for the deploy scripts. Those use a fake `docker`, `curl` and `flock`; the real `flock` was tried in a Linux container.
- Turned on by the owner on 2026-12-28. The deploy key was refused a shell, and the first run from GitHub ended with `OK: 7794a31 unchanged`, since the VPS had that commit already. An automatic update that builds has not run yet.
- What was done, step by step, is in `docs/deploy-notes.md` section 7.14 (in Vietnamese). Database and e2e tests were not run again, since the site's code did not change.
- No new dependency, no migration, and no new variable in `.env`.

### Phase 17: Name ideas for videos
- [x] A new video shows five names that follow its genres and category; one tap fills in the name
- [x] "Other names" shows five more, and names already in use are left out
- [x] Unit, database and e2e tests
- [ ] Owner: try it on the live site with your own genres

Notes:
- The 350 names are in `src/lib/title-names.ts`: 16 themes of 20, and 30 that fit any video. They were written for this site, not taken from another one. The repository is public, so keep them suggestive, never graphic.
- A theme is found by whole words in the slug of a genre or category ("Duo Sex" gives the couple names). For a genre with another name, add its slug to the `keywords` of a theme. Without a match the form says so and shows the general names.
- The names follow the chosen genres, not what is in the video.
- Lint, types, 731 unit tests and 384 database tests pass, the production build works, and the e2e suite passes in one run without a retry (321 tests over three widths, 28 for admin content, 2 logins; two workers, 6.3 minutes). The form was looked at on screen at 360, 768 and 1280 px.
- No migration, no new dependency and no new environment variable.

### Phase 18: Lively cinema
Design: `docs/superpowers/specs/2026-12-29-lively-cinema-design.md`.
Plan: `docs/superpowers/plans/2026-12-29-phase-18-lively-cinema.md`.

- [x] Shared motion, a clear top bar and a sliding tab marker
- [x] Home, lists, comic, video, album, reader and login
- [x] Tests for reduced motion, sideways scroll, skeletons and the marked chapter
- [x] Contrast on a white cover and frame times on a slow processor
- [x] Owner: try home, Browse and a comic on your own phone before the release
- [x] Owner: allow the push to `main`, which updates the live site

Notes:
- Lint, types, 731 unit tests and 384 database tests pass, the production build works, and the e2e suite passes in one run without a retry (375 tests and 2 logins, two workers, 8.8 minutes).
- With a white cover, all text that lies on it has at least 4.8 : 1. At a quarter of the processor speed, 95% of the frames of home, Browse and a comic take at most 16.8 ms. Both come from `scripts/check-look.ts`, which also takes pictures of every page. It is not part of CI, where the machines differ too much.
- The glow of the cover behind a page is a little darker than in the preview, because text on it was hard to read with a white cover.
- The owner tried it with sample data on their own phone on 2026-12-29, over the home network. Not tried before the release: real covers.
- No new dependency, no migration and no new environment variable.

### Phase 19: Colours from the cover
Design: `docs/superpowers/specs/2026-12-29-cover-colours-design.md`.
Plan: `docs/superpowers/plans/2026-12-29-phase-19-cover-colours.md`.

- [x] Three colours read from each cover, stored with the picture they are from
- [x] A job that keeps them up to date, also for covers that exist already
- [x] Light on pages and cards without a blur, with a limit for text
- [x] Contrast on the brightest covers, and frame times on a slow processor
- [x] Owner: try home, a comic, a video and an album on your own phone
- [x] Owner: allow the push to `main`, which updates the live site

Notes:
- Lint, types, 761 unit tests and 403 database tests pass, the production build works, and the e2e suite passes in one run without a retry (381 passed, 4 skipped, three workers, 6.2 minutes).
- On white and yellow covers, all text has at least 5.2 : 1. At a quarter of the processor speed, 95% of the frames of home, Browse and a comic take at most 16.8 ms.
- With the colours of 17 sample covers emptied, the job had read them all again within a minute. The live site fills in its covers the same way after the release.
- Fixed on the way: all browser tests shared the request limit of one computer (120 actions a minute), so admin tests failed when they ran fast. This computer is no longer limited outside production. Production is unchanged.
- One migration, which only adds two columns. No new dependency and no new environment variable.
- The owner tried it with sample data on their own phone on 2026-12-29, over the home network. Not tried before the release: real covers.

### Phase 20: The cover flies to its page
Design: `docs/superpowers/specs/2026-12-29-cover-flies-design.md`.
Plan: `docs/superpowers/plans/2026-12-29-phase-20-cover-flies.md`.

- [x] Loading boxes that can be seen again
- [x] A skeleton in the shape of the tapped title, with its name, cover and light
- [x] The cover flies from the card to the page
- [x] Time on a production build, and Safari's engine
- [x] Owner: try a comic, a video and an album on your own phone
- [x] Owner: allow the push to `main`, which updates the live site

Notes:
- Lint, types, 762 unit tests and 403 database tests pass, and the production build works.
- All 421 e2e tests have a result: 417 passed, 4 skipped. This was not one clean run. The computer was busy with another program (load above 60 on 8 cores), so tests ran with two workers and could wait up to 25 seconds. In the main run (387 passed) the password test in `accounts.spec.ts` still ran out of time, which kept the 29 admin tests from starting. Run again, both passed.
- On a production build at 360 px, the cover starts to move 35 to 39 ms after the tap, also with an answer that is 600 ms late or a cover that is not in the cache. The page comes after 364 to 365 ms, about 17 ms later than before.
- The new tests and `motion.spec.ts` pass in Safari's engine as an iPhone 14.
- Fixed on the way: since phase 18 the grey loading boxes could not be seen, because their class had the name of a class in shadcn.
- No migration, no new dependency and no new environment variable.
- The owner tried it with sample data on their own phone on 2026-12-30, over the home network. Not tried before the release: real covers, and Bunny's real player over the cover.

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
| A friend's login leaks | Block it or make a new password on the People page; a `READER` can only read, and download if allowed, so nothing can be changed or deleted |
| No durable job queue | Stuck chapters are marked `FAILED` on startup and can be retried |
| A file cannot be deleted | It stays on a list in the database and is tried again until it is gone; the admin home mentions it after an hour |
