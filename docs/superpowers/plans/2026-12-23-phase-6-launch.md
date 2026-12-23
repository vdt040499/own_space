# Phase 6: Launch Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The site runs on one VPS with Docker behind HTTPS. It sends security headers, limits request rates, and writes structured logs. The database is backed up off the server and one restore has been tested. Friends can read a short terms and contact page. B2 and Bunny costs cannot grow without notice.

**Architecture:**
- **Containers:** one `docker-compose.prod.yml` on the VPS with four services:
  - `caddy`: TLS from Let's Encrypt, reverse proxy, access logs as JSON.
  - `app`: the Next.js `standalone` server.
  - `db`: PostgreSQL 19.
  - `tools`: one-off commands such as `prisma migrate deploy`, `user:upsert` and the backup upload. It is built from the same Dockerfile with full `node_modules`.
- **Security headers:** one pure function builds every header, including a static CSP, from the environment. `next.config.ts` applies it. Rate limits run in the proxy and in the webhook route, using one shared sliding-window module.
- **Logs:** server code writes one JSON line per event to stdout through `log`. Docker keeps the lines and rotates them.
- **Backups:** a host cron job dumps the database with `pg_dump -Fc` and keeps 7 days on the VPS. The `tools` container uploads each dump to a private B2 bucket. A restore check script restores the newest dump into a throwaway container and compares row counts.

**Tech Stack:** Next.js 16.5.3 (`output: "standalone"`), Prisma 7.10.1, PostgreSQL 19, Caddy 2 (Docker image, not an npm dependency), `aws4fetch` 1.0.20 (already installed), Vitest 5, Playwright 1.66.1.

**Spec:** `docs/superpowers/specs/2026-12-22-comic-video-site-design.md` sections 2 (anti-goals), 3, 7 (Phase 6), 8 and 9. Task list source: `PLAN.md` Phase 6. Also `docs/bunny-setup.md` section 7, steps 5, 7 and 8, which wait for a deployed site.

## Global Constraints

- **No new npm dependency.** Logging, rate limiting and the CSP are hand-written: each is under 100 lines, and the existing login limiter already shows the pattern. Caddy and PostgreSQL are Docker images.
- **Facts this plan relies on** (checked 2026-12-23):
  - **Standalone output** (bundled Next docs `output.md`):
    - `output: "standalone"` writes `.next/standalone/server.js`. `public` and `.next/static` must be copied next to it by hand.
    - `PORT` and `HOSTNAME` set the listen address.
    - A `.env` file that the build loads is copied into the standalone folder. So `.dockerignore` must exclude `.env*` (except `.env.example`).
  - **CSP** (bundled Next docs `content-security-policy.md`): nonces need dynamic rendering, and "Partial Prerendering (PPR) is incompatible with nonce-based CSP". This app uses `cacheComponents` and `partialPrefetching`, so the CSP is static, without nonces: `script-src 'self' 'unsafe-inline'`.
  - **`next.config.ts`** is read during `next build` and serialized into `server.js`. So the headers are fixed at build time from build-time environment values: `APP_ORIGIN`, `NEXT_PUBLIC_CDN_URL`, `B2_ENDPOINT`. None of these is a secret.
  - **Node 26 has no corepack.** Install pnpm in the image with `npm install -g pnpm@12.30.1`.
  - **B2 caps and alerts** (`backblaze.com/docs/cloud-storage-data-caps-and-alerts`):
    - Caps are daily dollar caps for storage and Class A, B and C transactions, with email alerts at 75% and 100%.
    - They can be set only in the web UI ("Caps & Alerts"). Without caps, charges are unlimited.
    - A request over a cap fails with HTTP 403.
  - **Bunny** (`bunny.net/docs/billing/negative-balance.md`, `auto-recharge.md`):
    - Bunny is prepaid. When the balance runs out, charges continue into a negative balance. Bunny emails daily, then disables the account after 4 days.
    - No threshold alert or spending cap is documented.
    - The Stream statistics API returns views and watch time, not bandwidth.
- **Client IP:**
  - The app domain points straight at the VPS (Cloudflare "DNS only", never proxied), so Caddy is the only hop.
  - The client IP is the **last** entry of `X-Forwarded-For`, the one Caddy added. Earlier entries come from the client and can be forged.
  - Check this against Caddy's `reverse_proxy` docs (headers section) in Task 3, before writing the helper.
- **Secrets:**
  - Secrets live only in `/srv/own-space/.env` on the VPS (mode 600) and reach containers through `env_file`.
  - The image contains no `.env`. Task 5 checks this.
  - The backup bucket is private and has its own B2 key, limited to that bucket.
- **UI:** Vietnamese text in `src/messages/vi.ts`, Tailwind only, no inline styles, existing components and tokens.
- **Checks:** Node 26.15.1, pnpm 12.30.1. `pnpm check`, `pnpm test:db` and `pnpm e2e` stay green after every task.

**Decisions made by this plan (owner may override):**
- **Hosting:** a VPS in **Singapore** (closest region to Vietnam with common providers), Ubuntu LTS, 2 vCPU and 2–4 GB RAM. `sharp` and `next build` need the memory, and the image is built on the VPS. Provider and domain are the owner's choice; the guide uses `<domain>`.
- **Caddy, not nginx:** automatic HTTPS and renewal with a 6-line `Caddyfile`.
- **Rate limits** (constants in `src/server/rate-limit/config.ts`):

  | Limit | Applies to |
  |---|---|
  | 600 requests per minute per IP | pages, including RSC prefetches |
  | 120 per minute per IP | non-GET requests (server actions) |
  | 120 per minute per IP | `/api/bunny-webhook` |

  At most 10,000 remembered keys per limiter. Over the limit, the app answers 429 with `Retry-After` and a Vietnamese text. Outside production, a request with no `X-Forwarded-For` is not limited, so e2e and `pnpm dev` are never throttled.
- **HSTS:** `max-age=31536000` is sent only when `APP_ORIGIN` starts with `https://`. `includeSubDomains` is not set, since the image CDN may live on a subdomain that the owner sets up differently.
- **Backups:** daily at 03:00 Asia/Ho_Chi_Minh. The VPS keeps the last 7. The B2 bucket `B2_BACKUP_BUCKET` hides files after 30 days and deletes hidden files after 1 day (lifecycle rule). The backup script refuses to run when `B2_BACKUP_BUCKET` equals the public bucket.
- **Terms page:**
  - At `/terms`, behind login like everything else, and linked from a small footer in the site layout.
  - The contact address comes from `CONTACT_EMAIL`: optional in development, required in production.
  - The draft text is in Task 4; the owner approves it.
- **Production smoke tests:** the four required flows (log in, read a chapter, search, publish a chapter) are already in `e2e/` against `next dev` with local drivers. Production refuses local drivers. So this phase adds a separate, read-only `e2e-prod` run against the deployed site. It checks the headers, CSP violations on every main page, login, reading, searching and playing a video. It never publishes or changes content.

## Review Focus

1. **The Bunny player needs the Referer.** A stricter `Referrer-Policy` (for example `no-referrer`) or a CSP without `frame-src https://player.mediadelivery.net` makes every video answer 403. The Task 2 test pins both values.
2. **Direct uploads cross origins.** `connect-src` must allow the B2 endpoint origin (presigned PUT) and `https://video.bunnycdn.com` (tus). Otherwise admin uploads fail only in production. The Task 2 test pins both; the Task 8 smoke opens the admin upload page and expects no CSP violation.
3. **A real reader must not hit the rate limit.** A 60-page chapter plus prefetches from one phone must stay under the page limit. Images come from the CDN and are not counted. The Task 3 test sends 300 page requests from one IP in one minute and expects no 429.
4. **A forged `X-Forwarded-For` must not dodge the limits.** A client that sends its own header gets the same key every time. The Task 3 test sends `X-Forwarded-For: 1.2.3.4, <real>` with changing first entries and expects one key.
5. **Backups hold password hashes and sessions.** The Task 6 test checks that the script refuses the public bucket. The guide makes the bucket private, with its own key.

---

### Task 1: Structured logs

**Files:**
- Create: `src/server/log.ts`, `src/server/log.test.ts`
- Modify:
  - every `console.*` call under `src/server`, `src/app/api` and `src/instrumentation.ts` (list: `rg -n "console\." src --glob '!**/*.test.*' --glob '!src/generated/**'`)
  - `eslint.config.mjs`: `no-console: "error"` for `src/**`. Client error boundaries may keep `console.error`, with a disable comment saying it runs in the browser.

**Interfaces:**
- Produces: `log.info(event: string, fields?: LogFields): void`, plus `log.warn` and `log.error`. `type LogFields = Record<string, unknown>`.
- One line of JSON on stdout: `{"time": ISO, "level", "event", ...fields}`. An `Error` in `fields.error` becomes `{ name, message, stack }`.

- [ ] **Step 1: Write the failing tests** in `src/server/log.test.ts`, capturing `process.stdout.write`:
  - `writes one JSON line with time, level and event`: `JSON.parse(line)` has `level: "info"`, `event: "video.recheck"`, and `time` matching ISO 8601.
  - `serializes an Error`: `fields.error` turns into `{ name: "Error", message: "boom", stack: expect.any(String) }`.
  - `redacts secret-looking keys`: keys matching `/secret|password|token|key|authorization|cookie/i` become `"[redacted]"`, at any depth.
  - `never throws on a circular value`: the line still parses, and the circular field becomes `"[unserializable]"`.
- [ ] **Step 2:** Run `pnpm vitest run src/server/log.test.ts`. Expected: FAIL (module missing).
- [ ] **Step 3:** Implement `log` in `src/server/log.ts` (`import "server-only"`). Use `JSON.stringify` with a replacer, and write with `process.stdout.write(line + "\n")`.
- [ ] **Step 4:** Replace the server `console.*` calls. Event names are dotted and stable: `chapter.interrupted`, `chapter.page_failed`, `chapter.process_threw`, `video.delete_failed`, `video.check_failed`, `video.recheck_failed`, `webhook.sync_failed`, `storage.delete_failed`. Turn the old message text into fields such as `{ chapterId, page, error }`.
- [ ] **Step 5:** Add the lint rule. Run `pnpm check`. Expected: PASS, with no `console` left in server code.
- [ ] **Step 6: Commit** `feat(log): write server logs as JSON lines`.

### Task 2: Security headers

**Files:**
- Create: `src/lib/security-headers.ts`, `src/lib/security-headers.test.ts`, `src/lib/video-hosts.ts` (`BUNNY_API_ORIGIN`, `BUNNY_PLAYER_ORIGIN`)
- Modify:
  - `next.config.ts`: `headers()` uses it, and the existing `X-Robots-Tag` moves into it.
  - `src/server/video/bunny-driver.ts`: imports the hosts.
  - `e2e/auth.spec.ts`: one header test.

**Interfaces:**
- Produces: `buildSecurityHeaders(input: { appOrigin: string; cdnUrl: string; b2Endpoint?: string; dev: boolean }): { key: string; value: string }[]`.
- It is pure, so `next.config.ts` can import it. It reads no `process.env` itself; `next.config.ts` passes the values in.

- [ ] **Step 1: Write the failing tests:**
  - `sends the fixed headers`:
    - `X-Content-Type-Options: nosniff`
    - `Referrer-Policy: strict-origin-when-cross-origin`
    - `X-Frame-Options: DENY`
    - `Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=()`
    - `Cross-Origin-Opener-Policy: same-origin`
    - `X-Robots-Tag: noindex, nofollow`
  - `CSP allows exactly what the site uses`. The directives, in order:
    - `default-src 'self'`
    - `script-src 'self' 'unsafe-inline'`
    - `style-src 'self' 'unsafe-inline'`
    - `img-src 'self' data: blob: <cdn origin>`
    - `font-src 'self'`
    - `connect-src 'self' <b2 origin> https://video.bunnycdn.com`
    - `frame-src https://player.mediadelivery.net`
    - `frame-ancestors 'none'`
    - `base-uri 'self'`
    - `form-action 'self'`
    - `object-src 'none'`
  - `uses origins, not full URLs`: a `cdnUrl` of `https://img.example.com/file/bucket` gives `https://img.example.com` in `img-src`.
  - `dev adds what Next dev needs`: `script-src` gains `'unsafe-eval'` and `connect-src` gains `ws:`. Neither appears when `dev: false`.
  - `HSTS only on https`: `Strict-Transport-Security: max-age=31536000` for `https://site.example`, and absent for `http://localhost:3000`.
  - `no b2 endpoint means no extra connect-src origin` (local driver).
- [ ] **Step 2:** Run the test. Expected: FAIL.
- [ ] **Step 3:** Implement `buildSecurityHeaders`. Use `new URL(x).origin` for every origin. Move the two Bunny host constants out of `bunny-driver.ts` into `src/lib/video-hosts.ts`, so the driver and the headers share them.
- [ ] **Step 4:** Wire it into `next.config.ts`:
  - `source: "/:path*"`.
  - `dev: process.env.NODE_ENV !== "production"`.
- [ ] **Step 5:** Add the e2e test to `e2e/auth.spec.ts`: `pages send the security headers`. The `/login` response has a CSP containing `frame-src https://player.mediadelivery.net`, and `referrer-policy` is `strict-origin-when-cross-origin`.
- [ ] **Step 6:** Run `pnpm check && pnpm e2e`. Expected: PASS. E2E runs with the dev CSP, so a page that the CSP breaks fails here.
- [ ] **Step 7: Commit** `feat(security): send CSP and security headers`.

### Task 3: Request rate limits and the client IP

**Files:**
- Create:
  - `src/server/rate-limit/sliding-window.ts`
  - `src/server/rate-limit/config.ts`
  - `src/server/rate-limit/request-limit.ts`
  - `src/server/http/client-ip.ts`
  - tests next to each
- Modify:
  - `src/server/auth/rate-limit.ts`: built on the sliding window; its tests are unchanged and must still pass.
  - `src/app/login/actions.ts`: uses `clientIp`.
  - `src/proxy.ts`
  - `src/app/api/bunny-webhook/route.ts`
  - `src/messages/vi.ts`: `rateLimited: "Bạn thao tác quá nhanh. Vui lòng thử lại sau ít phút."`

**Interfaces:**
- Produces:
  - `createSlidingWindow(opts: { max: number; windowMs: number; maxKeys: number }, now?: () => number)`, returning `{ count(key: string): number; add(key: string): void; reset(key: string): void; size(): number }`.
  - `clientIp(headers: Headers): string | null`: the last `X-Forwarded-For` entry, trimmed, or `null`.
  - `checkRequestLimit(request: Request, limiters: RequestLimiters, production: boolean): Response | null`: `null` means allowed; otherwise a 429 response.
  - `RequestLimiters = { page: SlidingWindow; action: SlidingWindow }`.
  - The webhook uses its own `webhookLimiter`.

- [ ] **Step 1:** Read Caddy's `reverse_proxy` docs (headers section) and confirm how it sets `X-Forwarded-For` for an untrusted client. If it **replaces** the header, the last entry is still correct. Note what the docs say in the `client-ip.ts` JSDoc.
- [ ] **Step 2: Write the failing tests:**
  - `client-ip.test.ts`:
    - `takes the last entry`: `"9.9.9.9, 1.2.3.4"` gives `"1.2.3.4"`.
    - `a forged prefix does not change the result`: three different first entries give the same IP.
    - `missing or blank header gives null`.
  - `request-limit.test.ts`, using an injected clock and small limits:
    - `allows up to max then answers 429 with Retry-After in seconds`.
    - `POST counts against the action limit, GET against the page limit`.
    - `300 GETs from one IP in a minute pass with the real config` (Review Focus 3).
    - `different IPs do not share a budget`.
    - `outside production, no X-Forwarded-For is never limited`.
    - `in production, no X-Forwarded-For is limited under the key "unknown"`.
    - `the 429 body is messages.rateLimited and Content-Type is text/plain; charset=utf-8`.
  - `sliding-window.test.ts`: `forgets hits older than the window` and `never holds more than maxKeys`.
- [ ] **Step 3:** Run the tests. Expected: FAIL.
- [ ] **Step 4:** Implement the three modules.
  - Refactor `createLoginLimiter` onto `createSlidingWindow`:
    - `isBlocked = count >= max`
    - `recordFailure = add`
  - Run `pnpm vitest run src/server/auth` unchanged. Expected: PASS.
- [ ] **Step 5:** In `src/proxy.ts`, call `checkRequestLimit` before the session check. A limited request logs `log.warn("rate_limited", { ip, path, method })`.
  - In the webhook route, check `webhookLimiter` before reading the body.
  - In `src/app/login/actions.ts`, replace the first-entry parsing with `clientIp(...) ?? "unknown"`.
- [ ] **Step 6:** Run `pnpm check && pnpm test:db && pnpm e2e`. Expected: PASS. E2E sends no `X-Forwarded-For` in development, so it is never limited.
- [ ] **Step 7: Commit** `feat(security): rate-limit pages, actions and the webhook per client IP`.

### Task 4: Terms and contact page

**Files:**
- Create:
  - `src/app/(site)/terms/page.tsx`
  - `src/components/site-footer.tsx`
  - `e2e/terms.spec.ts`
- Modify:
  - `src/app/(site)/layout.tsx`: renders the footer.
  - `src/lib/env-schema.ts` and its test: `CONTACT_EMAIL`, an optional email, required when `NODE_ENV=production`.
  - `src/lib/routes.ts`: `routes.terms = "/terms"`.
  - `src/messages/vi.ts`: a `terms` block.
  - `.env.example`

**Interfaces:**
- Consumes: `env.CONTACT_EMAIL` from `src/server/env.ts`.

- [ ] **Step 1: Write the failing tests:**
  - env schema:
    - `CONTACT_EMAIL must be an email`.
    - `CONTACT_EMAIL is required in production`. Reuse the existing production test fixture with b2 and bunny set.
  - `e2e/terms.spec.ts`:
    - `the footer links to the terms page, which shows the contact address`.
    - `the terms page has no horizontal scroll at 360 px`.
- [ ] **Step 2:** Run them. Expected: FAIL.
- [ ] **Step 3:** Implement the page with the existing typography tokens. A server component reads `env.CONTACT_EMAIL` and shows a `mailto:` link. When the address is missing (development only), the contact line is left out.
  - Draft copy, for the owner to approve:
    - Heading: `Điều khoản và liên hệ`.
    - Paragraph 1: `Own Space là trang riêng tư. Truyện và video ở đây là tác phẩm của chủ trang, chỉ dành cho bạn bè được mời.`
    - Paragraph 2: `Vui lòng không chia sẻ tài khoản, tải xuống hay đăng lại nội dung ở nơi khác.`
    - Paragraph 3: `Trang không thu thập dữ liệu cá nhân. Tiến độ đọc và xem chỉ lưu trên trình duyệt của bạn.`
    - Contact: `Liên hệ: <email>`.
- [ ] **Step 4:** Run `pnpm check && pnpm e2e`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(site): add a terms and contact page`.

### Task 5: Production image and compose file

**Files:**
- Create:
  - `Dockerfile`
  - `.dockerignore`
  - `docker-compose.prod.yml`
  - `deploy/Caddyfile`
  - `.env.production.example`: every production variable, empty, plus `DOMAIN`, `ACME_EMAIL`, `B2_BACKUP_BUCKET`, `B2_BACKUP_KEY_ID`, `B2_BACKUP_APPLICATION_KEY`.
- Modify:
  - `.github/workflows/ci.yml`: a `docker` job runs `docker build --target runner` with dummy non-secret build args.
  - `package.json`: `"start:standalone": "node .next/standalone/server.js"` for local checks.
  - `next.config.ts`: `output: "standalone"`.

**Interfaces:**
- Produces:
  - Image targets `runner` (the app) and `tools` (full workspace plus `pnpm`).
  - Build args `APP_ORIGIN`, `NEXT_PUBLIC_CDN_URL`, `B2_ENDPOINT`. They are inlined or baked into the headers, and none is secret.
  - Compose service names `caddy`, `app`, `db`, `tools`.

- [ ] **Step 1: Write the Dockerfile.** Stages:
  - `deps`: base on the official Debian slim image for `26.15.1`; check the current tag on Docker Hub, and avoid Alpine because of `sharp` and Prisma. Install `pnpm@12.30.1` with npm, then run `pnpm install --frozen-lockfile`.
  - `build`: `pnpm build`.
  - `tools`: the `deps` and `build` contents.
  - `runner`:
    - copies `.next/standalone`, `.next/static` and `public`;
    - runs as user `node`;
    - sets `ENV HOSTNAME=0.0.0.0 PORT=3000 NODE_ENV=production`;
    - `CMD ["node", "server.js"]`;
    - `HEALTHCHECK` with `node -e` fetching `http://127.0.0.1:3000/health`.
- [ ] **Step 2: Write `.dockerignore`.** It excludes `.env*` except `!.env.example`, plus `node_modules`, `.next*`, `.dev-*`, `sample_data`, `e2e/screenshots`, `test-results`, `playwright-report`, `.git`, and the iCloud duplicates `* 2.*`.
- [ ] **Step 3: Write `docker-compose.prod.yml`:**
  - `db`: `restart: unless-stopped`, a named volume, no published port.
  - `app`: `env_file: .env`, depends on a healthy `db`, no published port.
  - `caddy`: ports 80 and 443, volumes for `/data` and `/config`.
  - `tools`: `profiles: ["tools"]`, so it runs only with `docker compose run`.
  - All services use the `json-file` logging driver with `max-size: 10m`, `max-file: 5`.
- [ ] **Step 4: Write `deploy/Caddyfile`:** `{$DOMAIN} { encode zstd gzip; reverse_proxy app:3000; log { output stdout; format json } }`.
- [ ] **Step 5: Check the image locally.** Use a throwaway `.env` with `STORAGE_DRIVER=b2` and `VIDEO_DRIVER=bunny`, filled from the dev `.env`, plus `APP_ORIGIN=http://localhost:8080`. Run on port 8080 with the `app` port published by an override file. Expected:
  - `docker run --rm <image> ls -a /app` shows no `.env`.
  - `/health` answers 200.
  - Log lines are JSON.
  - `docker compose run --rm tools pnpm exec prisma migrate deploy` applies all migrations to the empty database.
  - `docker compose exec app node -e "require('sharp')"` exits 0.
  - Uploading and processing a 3-page chapter from the browser works. This proves `sharp`, B2 and the CSP `connect-src` in a production build.
- [ ] **Step 6:** Run `pnpm check`. Push the branch; the CI `docker` job is green.
- [ ] **Step 7: Commit** `build: add the production Docker image and compose file`.

### Task 6: Backups and a tested restore

**Files:**
- Create:
  - `deploy/backup.sh`: runs on the VPS host from cron.
  - `deploy/restore-check.sh`
  - `scripts/backup-upload.ts`: runs in `tools`, and signs with `aws4fetch` the same way as `scripts/b2-set-cors.ts`.
  - `scripts/backup-upload.test.ts`
- Modify: `package.json` (`"backup:upload": "tsx scripts/backup-upload.ts"`)

**Interfaces:**
- Produces:
  - `pnpm backup:upload <file>` uploads to `B2_BACKUP_BUCKET` under the key `db/<yyyy-mm-dd>T<hhmm>.dump`.
  - Exit 0 on success. Exit 1 with a message that names no secret.
  - `planBackupUpload(env, fileName): { bucket: string; key: string }` throws when the bucket is missing or equals `B2_PUBLIC_BUCKET`.

- [ ] **Step 1: Write the failing tests** in `scripts/backup-upload.test.ts`:
  - `refuses the public bucket` (Review Focus 5).
  - `refuses when the backup bucket or key is missing`.
  - `builds the key from the dump's time`: `2026-12-24T0300.dump` gives `db/2026-12-24T0300.dump`.
  - `error messages never contain the key values`.
- [ ] **Step 2:** Run them. Expected: FAIL.
- [ ] **Step 3:** Implement `scripts/backup-upload.ts`: one signed `PUT` with `aws4fetch`. Files up to 5 GB need no multipart, which is plenty for this database.
- [ ] **Step 4: Write `deploy/backup.sh`** (`set -euo pipefail`):
  - Run `docker compose exec -T db pg_dump -Fc` into `/srv/own-space/backups/<stamp>.dump`.
  - Run `docker compose run --rm -v …:/backups tools pnpm backup:upload /backups/<stamp>.dump`.
  - Delete local dumps older than 7 days.
  - Log one JSON line to stdout.
  - The cron line, `0 3 * * *` with `CRON_TZ=Asia/Ho_Chi_Minh`, goes in the guide.
- [ ] **Step 5: Write `deploy/restore-check.sh`:**
  - Start a throwaway `postgres:19-alpine` container with no published port.
  - `pg_restore` the newest dump into it.
  - Compare `count(*)` of `User`, `Title`, `Chapter`, `Page`, `Video` and `Category` with the live database. Print both columns.
  - Exit 1 on any difference.
  - Always remove the container (`trap`).
- [ ] **Step 6:** Run both scripts locally against the dev database, then once on the VPS after Task 8. Paste the real output into `PLAN.md` Phase 6 notes.
- [ ] **Step 7: Commit** `feat(ops): back up the database to B2 and check a restore`.

### Task 7: Usage caps and alerts

**Files:**
- Modify:
  - `docs/b2-setup.md`: new section "Caps & Alerts", plus the backup bucket and its key.
  - `docs/bunny-setup.md`, section 8 "Cost":
    - auto-recharge off;
    - what happens at a negative balance;
    - the Stream library's bandwidth limit, if the docs offer one.

- [ ] **Step 1:** Read `bunny.net/docs/cdn/performance/network-limits.md` and the Billing pages. Answer two questions:
  - Can a Stream library's pull zone have a **monthly bandwidth limit**?
  - Can auto-recharge be turned off?
  Write down only what the docs say, with the date.
- [ ] **Step 2: Write the B2 section:**
  - Daily caps for storage, Class B and Class C, with email alerts at 75% and 100%.
  - Starting values, a few times the expected daily cost; the owner fills them in.
  - What a hit cap does: images answer 403 until the next day.
  - Backup bucket: private, server-side encryption on, a lifecycle rule (hide after 30 days, delete hidden after 1 day), and a key limited to it with `b2_create_key bucketIds`.
- [ ] **Step 3: Write the Bunny section:**
  - Turn off auto-recharge and keep a small prepaid balance.
  - The balance can still go negative for up to 4 days, so the worst case is the balance plus about 4 days of use.
  - Set the bandwidth limit if Step 1 found one.
  - Check the Stream statistics page weekly. The `PLAN.md` risk table already says this.
- [ ] **Step 4: Commit** `docs: set B2 caps and Bunny cost limits`.

### Task 8: Deploy guide, production smoke tests and go-live

**Files:**
- Create:
  - `docs/deploy.md`
  - `e2e-prod/smoke.spec.ts`
  - `playwright.prod.config.ts`
- Modify:
  - `package.json`: `"e2e:prod": "playwright test -c playwright.prod.config.ts"`
  - `docs/bunny-setup.md`: section 7 results.
  - `PLAN.md`: Phase 6 ticks and notes.

**Interfaces:**
- Consumes: `PROD_URL`, `PROD_READER_EMAIL`, `PROD_READER_PASSWORD`, `PROD_ADMIN_EMAIL`, `PROD_ADMIN_PASSWORD` from the shell, never from a file in the repo.

- [ ] **Step 1: Write `e2e-prod/smoke.spec.ts`.** It is read-only and collects `securitypolicyviolation` events and console errors on every page:
  - `security headers are present`: the CSP contains `frame-src https://player.mediadelivery.net`, plus HSTS and `referrer-policy`.
  - `reader logs in, searches, opens a title and reads a chapter with no CSP violation`.
  - `reader plays a video: the player iframe loads with no 403 and no CSP violation`.
  - `admin opens the chapter and video upload pages with no CSP violation`. It uploads nothing.
  - `robots.txt disallows everything and pages send X-Robots-Tag`.
  - `a logged-out visitor is sent to login`.
- [ ] **Step 2: Write `docs/deploy.md`** in the style of `docs/b2-setup.md`:
  - VPS and firewall: ports 22, 80 and 443 only; SSH key login only.
  - Docker install.
  - DNS: an A record, "DNS only".
  - `/srv/own-space` layout and `.env` with mode 600.
  - Build and start.
  - Migrations.
  - First accounts with `user:upsert --allow-production`.
  - Backups and cron.
  - Updating: `git pull`, build, `up -d`, then migrate.
  - Rollback: the previous image tag.
  - Logs: `docker compose logs`.
  - The checklist of `docs/bunny-setup.md` steps that wait for deployment.
- [ ] **Step 3: Deploy, with the owner.** This is a paid action, so ask first. Follow `docs/deploy.md` on the VPS, then:
  - Run `pnpm e2e:prod` from the dev machine against the site. Expected: all pass.
  - Run `deploy/restore-check.sh` on the VPS. Expected: counts match.
  - Bunny section 7, steps 5, 7 and 8:
    - a webhook arrives (status changes in well under 60 s);
    - the player is refused on another domain;
    - the owner watches on their phone;
    - remove `localhost` from Allowed domains.
- [ ] **Step 4: Check "Done when".** All tests pass, the restore works, and the owner has read a chapter and watched a video on their own phone at acceptable speed. Tick Phase 6 in `PLAN.md` with the real outputs.
- [ ] **Step 5: Commit** `docs: add the deployment guide and production smoke tests`.

## Not in this plan

- **The in-site navigation bug** (leaving the upload page with a link gives no warning when the tab is then closed). The owner chooses the fix later: block navigation, or keep uploads alive in the layout.
- **An admin usage panel from the Bunny statistics API.** It shows views, not bandwidth, so it would not catch the cost that matters.
- **Monitoring or uptime alerts** beyond Docker's `HEALTHCHECK` and `restart: unless-stopped`.
