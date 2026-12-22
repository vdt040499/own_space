# Phase 3: Login and Reader Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The whole site sits behind email/password login. Readers browse, search and open comics from the database, and read chapters in a vertical reader that does not jump while images load. Progress is kept in the browser.

**Architecture:**
- **Auth:** Login is custom, with no auth library. Passwords are hashed with Node's built-in `crypto.scrypt`. Sessions live in the database and are reached through an opaque random token in an httpOnly cookie; the database stores only an HMAC of that token. `proxy.ts` sends visitors without a cookie to `/login`. That check only looks for the cookie, so the real check is `requireUser()` on the server in every page and server action. Server Actions get CSRF protection from Next's built-in Origin check plus a `SameSite=Lax` cookie.
- **Images:** URLs are built from `NEXT_PUBLIC_CDN_URL` plus the stored key. In development, that base points at a dev-only route that draws original SVG placeholder pages.
- **Reader:** A client component draws plain `<img>` tags with real width and height. Images load lazily, and the next pages load early as the reader scrolls toward them.

**Tech Stack:** Next.js 16.5.3 (App Router, `proxy.ts`, Server Actions, `cacheComponents`), Prisma 7.10.1, Node `crypto`, React 19 (`useActionState`), Tailwind 4, shadcn/ui, Zod 4, Vitest 5, Playwright 1.66.1.

**Spec:** `docs/superpowers/specs/2026-12-22-comic-video-site-design.md` (auth, reader and Phase 3 sections). Task list source: `PLAN.md` Phase 3.

## Global Constraints

- **No new dependencies.**
  - Hashing uses `node:crypto`.
  - The command-line prompt uses `node:readline`.
  - The chapter sheet comes from shadcn's `sheet` component, which uses `@base-ui/react` (already installed). If `shadcn add sheet` wants to install a package, stop and report it.
- **Next 16 facts this plan relies on (from the bundled docs):**
  - Middleware is now `src/proxy.ts`.
  - A Server Action whose Origin does not match Host is rejected unless that origin is listed in `serverActions.allowedOrigins`. Leave `allowedOrigins` unset.
  - When `cacheComponents` is on, reading `cookies()`, `headers()`, `params` or `searchParams` outside `<Suspense>` is a runtime error. Every page that calls `requireUser()` sits under a `loading.tsx` boundary.
- **Every page except `/login` calls `requireUser()` on the server.** A unit test enforces this (Task 2). Route handlers outside the allowlist (`/health`, `/dev-images`) do the same.
- **The session cookie:**
  - Name `os_session`.
  - `httpOnly`, `SameSite=Lax`, `path=/`.
  - `Secure` when `APP_ORIGIN` starts with `https:`.
  - Lasts 30 days. The expiry is fixed and does not slide.
  - The token is 32 random bytes in base64url.
  - The database stores only `HMAC-SHA256(SESSION_SECRET, token)` as hex.
- **Password storage:**
  - Format `scrypt$<N>$<r>$<p>$<saltB64>$<hashB64>`, with N=2^16, r=8, p=1, a 16-byte salt and a 64-byte key.
  - Compare with `timingSafeEqual`.
  - The minimum password length is 12.
- **Login rate limit:**
  - At most 5 failed attempts per (lower-cased email + client IP) in a sliding 15-minute window.
  - A successful login clears the key.
  - The limiter lives in memory, which is fine because the app runs as one Node process (spec).
- **One generic login error for every failure.** Neither the message nor the timing says whether the email exists: when the user is unknown, verify against a fixed dummy hash.
- **The `next` redirect only accepts a path on this site.** It must start with a single `/`, must not contain `//` or a backslash, and must not be `/login`. Anything else becomes `/`.
- **Passwords never appear in `argv`, logs, the URL or a test snapshot.**
- **noindex everywhere:**
  - `X-Robots-Tag: noindex, nofollow` on every response, set in `next.config.ts` `headers()`.
  - `robots.ts` disallows `/`.
  - The existing metadata noindex stays.
- **Store keys, never URLs.**
  - `imageUrl(key)` = `NEXT_PUBLIC_CDN_URL` with any trailing `/` removed, then `/`, then the key with each path segment URI-encoded.
  - `NEXT_PUBLIC_CDN_URL` is added to the server env schema, so a missing value stops startup.
- **UI text is Vietnamese and lives in `src/messages/vi.ts`.** Code, comments, commits and seed content are English.
- **Values live in named constants, never inline:**
  - `src/server/auth/config.ts`: the cookie, session, scrypt and rate-limit values.
  - `src/lib/reader-config.ts`: the reader values.
- **Node 26.15.1, pnpm 12.30.1.** `pnpm check` and `pnpm test:db` stay green. `pnpm e2e` runs against the `_test` database, never the dev one.

**Decisions made by this plan (owner may override):**
- **Custom auth instead of an auth library.** There are only two accounts, the cookie handling is small, and it adds no dependency. Sessions are database rows, so changing a password logs out all of that user's devices.
- **The account command:**
  - `pnpm user:upsert --role ADMIN|READER --email <e> --name <n>` creates the user, or updates it when the email exists.
  - The password comes from piped stdin, or else from a prompt that does not echo. It is asked for twice and must match.
  - On update, the user's sessions are deleted.
  - Like the seed, it refuses to run when `NODE_ENV=production` unless `--allow-production` is passed. Phase 6 needs it on the server.
- **Shared reader account:** many friends can be logged in on the shared READER account at once, because each device gets its own session row.
- **Development images:** `/dev-images/<key>` serves an original SVG (dark panel, page number, size) at the size stored in the `Page` row, so the reader can be built before Phase 4 storage exists. Outside `NODE_ENV=development` it returns 404. Local `.env` sets `NEXT_PUBLIC_CDN_URL=http://localhost:3000/dev-images`, and e2e sets the same on port 3200.
- **60-page chapter:** "The Last Lighthouse Keeper" chapter 12 gets exactly 60 pages through a `pageCount` override on `SeedChapter`. This is the "60-page chapter" in the Done-when check.
- **Reader images are plain `<img>`, not `next/image`.** The reader must control `loading`, `fetchPriority`, `onError` and the retry URL itself, and Phase 4 already produces sized WebP files. The one ESLint disable carries a comment explaining why.
- **Image loading:**
  - The first 2 pages load eagerly, and page 1 gets `fetchPriority="high"`.
  - The rest use `loading="lazy"`.
  - When page *i* comes within 1 viewport of the screen, pages *i+1…i+3* switch to eager.
- **Reader controls:**
  - A top bar shows the title, chapter and a chapter-list button. A bottom bar shows previous chapter, width and next chapter.
  - The bars hide after the reader scrolls down 1 screen and come back on tap or on scroll up.
  - `ArrowLeft` and `ArrowRight` go to the previous and next chapter. They are ignored while focus is in an input or the sheet is open.
- **Width setting:**
  - Three options: narrow `max-w-xl`, medium `max-w-3xl` (default), full `max-w-none`.
  - Stored in localStorage key `os.reader.width.v1`.
- **Progress:**
  - Stored in localStorage key `os.progress.v1` as a map of title slug to `{ titleName, type, chapterNumber, page, updatedAt }`.
  - Keeps the newest 50 titles.
  - Corrupt or unknown data reads as empty and is overwritten on the next save.
  - Saved when the page at the top of the screen changes, at most once per 1000 ms.
- **Resume:** the "Đọc tiếp" link opens `/titles/<slug>/chapters/<n>#page-<p>`, and the reader scrolls to that page after loading.
- **Route groups:**
  - `src/app/(site)` holds the pages with the site header and bottom nav.
  - `src/app/(reader)` holds the full-screen reader.
  - `/login` sits at the top level with no site chrome.
- **Placeholder data goes.** The Vietnamese placeholder titles are deleted. Cards now show database data, and the Phase 1 e2e tests switch to the English seed titles.
- **Video titles are listed only.** Their details page lists episodes without links. Playback is Phase 5.

## Review Focus

1. **Open redirect through `?next=`.** `//evil.example`, `/\evil.example`, `https://evil.example`, `/%2F%2Fevil.example`, `javascript:` and a very long value must all land on `/`. Tested in Task 1 (`safeRedirectPath`) and Task 2 (e2e login with `next=//evil.example` ends on `/`).
2. **A forged, expired or deleted session cookie must count as logged out, with no crash and no partial page.** Tested in Task 1 (DB tests) and Task 2 (e2e with a forged cookie).
3. **The login form must not tell whether an email exists.** Unknown email and wrong password give the same message. In the unit test, the unknown-email path still runs a scrypt verify (spy).
4. **Corrupt localStorage** (`"{"`, `null`, an array, wrong field types, 10 000 entries) must not break the home page or the reader. Tested in Task 4 (unit) and Task 6 (e2e with a seeded corrupt value).
5. **Chapter-number URLs in odd forms** (`12.50`, `012`, `abc`, `-1`) must resolve to the same chapter or show the Vietnamese 404, never a 500. Tested in Task 6 (e2e).

---

### Task 1: Auth core (sessions, passwords, rate limit, redirect)

**Files:**
- Modify: `prisma/schema.prisma` (add `Session`; add the `sessions` relation on `User`)
- Create: `prisma/migrations/<timestamp>_sessions/migration.sql` (generated with `pnpm db:migrate --name sessions`)
- Create: `src/server/auth/config.ts`, `password.ts`, `session.ts`, `rate-limit.ts`, `require.ts`
- Create: `src/lib/safe-redirect.ts`
- Modify: `test/clean-database.ts` (delete sessions first)
- Test: `src/server/auth/password.test.ts`, `src/server/auth/rate-limit.test.ts`, `src/lib/safe-redirect.test.ts`, `src/server/auth/session.db.test.ts`

**Interfaces:**
- Produces:
  - `model Session { id String @id @default(cuid()); tokenHash String @unique; userId String; user User @relation(onDelete: Cascade); expiresAt DateTime; createdAt DateTime @default(now()); @@index([userId]) }`
  - `config.ts` exports `SESSION_COOKIE = "os_session"`, `SESSION_TTL_MS`, `SESSION_TOKEN_BYTES = 32`, `SCRYPT = { N: 65536, r: 8, p: 1, saltBytes: 16, keyBytes: 64 }`, `PASSWORD_MIN_LENGTH = 12`, `LOGIN_LIMIT = { maxFailures: 5, windowMs: 900_000 }`.
  - `password.ts`: `hashPassword(plain: string): Promise<string>`; `verifyPassword(plain: string, stored: string): Promise<boolean>`, which returns false and never throws for malformed `stored`; `DUMMY_PASSWORD_HASH: string`, computed once on first use.
  - `session.ts`:
    - `createSession(userId: string, db?): Promise<{ token: string; expiresAt: Date }>`
    - `findSessionUser(token: string | undefined, db?, now?): Promise<SessionUser | null>`. An expired row is deleted and returns null.
    - `deleteSession(token: string, db?)`
    - `deleteUserSessions(userId: string, db?)`
    - `hashToken(token: string): string`
    - `SessionUser = { id: string; email: string; name: string; role: "ADMIN" | "READER" }`
  - `require.ts`:
    - `getSessionUser = cache(async () => …)`, which reads the cookie through `cookies()`.
    - `requireUser(nextPath?: string): Promise<SessionUser>`, which redirects to `/login?next=…` when there is no user.
    - `requireAdmin(): Promise<SessionUser>`, which calls `forbidden()` (or `notFound()` if `forbidden` needs an experimental flag; check the bundled docs) for a READER.
  - `rate-limit.ts`: `createLoginLimiter(opts = LOGIN_LIMIT, now = Date.now)` returns `{ isBlocked(key): boolean; recordFailure(key): void; reset(key): void }`, and `loginLimiter` is a module singleton.
  - `safe-redirect.ts`: `safeRedirectPath(next: unknown): string`.

- [ ] **Step 1: Write the failing unit tests**
  - `password.test.ts`:
    - A round trip verifies true.
    - A wrong password gives false.
    - Two hashes of the same password differ (salt).
    - The stored value matches `/^scrypt\$65536\$8\$1\$[A-Za-z0-9+/=]+\$[A-Za-z0-9+/=]+$/`.
    - `verifyPassword("x", s)` is false for `s` ∈ `["", "scrypt$1$2", "bcrypt$…", "scrypt$65536$8$1$!!$!!"]`.
  - `rate-limit.test.ts` (fake clock):
    - 4 failures leave the key unblocked, and the 5th blocks it.
    - Another email or IP key is not blocked.
    - After `windowMs + 1` the key is unblocked.
    - `reset` unblocks it at once.
  - `safe-redirect.test.ts`:
    - `"/titles/a?x=1"` stays as it is.
    - `undefined`, `""`, `"//evil.example"`, `"/\\evil.example"`, `"https://evil.example"`, `"javascript:alert(1)"`, `"/login"`, `"/login?next=/x"`, `"titles"` and a 2049-character path all give `"/"`.
    - `"/%2F%2Fevil.example"` gives `"/"`. Decode once before checking.
- [ ] **Step 2: Run** `pnpm vitest run --project unit src/server/auth src/lib/safe-redirect.test.ts`. Expected: FAIL, modules not found.
- [ ] **Step 3: Implement** `config.ts`, `password.ts`, `rate-limit.ts` and `safe-redirect.ts`.
  - Call `scrypt` with `maxmem: 128 * N * r * 2`.
  - Parse the stored string defensively: any wrong part count, non-number or bad base64 gives false.
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Add the `Session` model. Run** `pnpm db:migrate --name sessions`. Expected: a new migration folder. Then run `pnpm exec prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code`. Expected: "No difference detected".
- [ ] **Step 6: Write the failing DB test** `session.db.test.ts`:
  - `createSession` returns a 43-character base64url token, and the stored `tokenHash` is not equal to the token.
  - `findSessionUser(token)` returns the user with no `passwordHash` field.
  - These all return null: `findSessionUser("forged")`, `findSessionUser(undefined)`, and a token whose row has `expiresAt` in the past (the row is deleted afterwards).
  - After `deleteSession(token)`, the result is null.
  - `deleteUserSessions` removes only that user's rows.
  - Deleting the user cascades to their sessions.
- [ ] **Step 7: Run** `pnpm test:db`. Expected: FAIL in `session.db.test.ts`. Implement `session.ts`. Run again. Expected: PASS.
- [ ] **Step 8: Implement `require.ts`.** No unit test: it is a thin wrapper over Next APIs and is covered by the e2e tests in Task 2.
- [ ] **Step 9: Commit**
  - First: `feat(auth): add scrypt password hashing, login rate limiter and safe redirect`
  - Second: `feat(auth): add database sessions with hashed tokens`

### Task 2: Login, logout, accounts command, access gate, noindex, e2e harness

**Files:**
- Create: `src/lib/auth-schemas.ts` (`loginInput`, `userUpsertInput`)
- Create: `src/server/auth/login.ts` (`attemptLogin`, the action's core logic, testable without Next)
- Create: `src/server/auth/users.ts` (`upsertUser`)
- Create: `src/app/login/page.tsx`, `src/app/login/login-form.tsx` (client, `useActionState`), `src/app/login/actions.ts` (`loginAction`), `src/app/(site)/actions.ts` (`logoutAction`)
- Create: `scripts/user-upsert.ts`; add `"user:upsert": "tsx scripts/user-upsert.ts"` to `package.json`
- Create: `src/proxy.ts`, `src/app/robots.ts`
- Move: `src/app/page.tsx`, `loading.tsx`, `error.tsx` → `src/app/(site)/`
- Create: `src/app/(site)/layout.tsx` (SiteHeader + main + MobileNav, moved out of the root layout)
- Modify: `src/app/layout.tsx`, which keeps html/body/fonts/skip link/metadata
- Modify: `src/components/site-header.tsx` (logout button: a `<form action={logoutAction}>`)
- Modify: `next.config.ts` (`headers()` → `X-Robots-Tag`)
- Modify: `src/messages/vi.ts` (`auth` namespace)
- Create: `test/reset-test-database.ts`, by extracting the reset from `test/db-global-setup.ts`, which then calls it
- Create: `e2e/global-setup.ts`, `e2e/auth.setup.ts`, `e2e/auth.spec.ts`, `e2e/support/accounts.ts`
- Modify: `playwright.config.ts`, `.gitignore` (`/e2e/.auth/`)
- Test: `src/server/auth/login.db.test.ts`, `src/server/auth/users.db.test.ts`, `src/lib/auth-schemas.test.ts`, `test/require-auth.test.ts`

**Interfaces:**
- Consumes: everything Task 1 produces.
- Produces:
  - `loginInput = z.object({ email: z.string().trim().toLowerCase().email().max(254), password: z.string().min(1).max(1024), next: z.string().optional() })`.
  - `attemptLogin(input: unknown, ip: string, deps = { db, limiter: loginLimiter }): Promise<{ ok: true; token: string; expiresAt: Date; redirectTo: string } | { ok: false; error: "invalid" | "rate_limited" }>`.
  - `upsertUser({ role, email, name, password }, db?): Promise<{ id: string; created: boolean }>`, which rejects passwords shorter than `PASSWORD_MIN_LENGTH` and calls `deleteUserSessions` on update.
  - `routes.login = "/login"`.
  - `messages.auth = { title, email, password, submit, invalid: "Email hoặc mật khẩu không đúng.", rateLimited: "Bạn thử quá nhiều lần. Vui lòng đợi 15 phút.", logout: "Đăng xuất" }`.
  - `e2e/support/accounts.ts` exports `readE2eAccounts(): { reader: { email; password }; admin: { email; password } }`, read from `e2e/.auth/accounts.json`.
  - `READER_STATE = "e2e/.auth/reader.json"`.

- [ ] **Step 1: Write the failing tests**
  - `auth-schemas.test.ts`:
    - `" Owner@Example.COM "` becomes `"owner@example.com"`.
    - A non-email and an empty password are rejected.
  - `login.db.test.ts`, using a real user from `upsertUser` and a fresh limiter per test:
    - The correct password gives `ok:true`, and its token finds the user.
    - A wrong password and an unknown email both give `{ok:false,error:"invalid"}`.
    - The unknown-email path calls `verifyPassword` once (`vi.spyOn`).
    - After 5 wrong attempts, the correct password gives `rate_limited`.
    - `next:"//evil.example"` gives `redirectTo:"/"`.
    - `next:"/browse"` gives `redirectTo:"/browse"`.
  - `users.db.test.ts`:
    - Create, then update with the same email, gives `created:false` and the old password stops working.
    - The user's sessions are gone after the update.
    - An 11-character password throws.
  - `test/require-auth.test.ts` globs `src/app/**/page.tsx` and `src/app/**/route.ts`:
    - Every page except `src/app/login/page.tsx` contains `requireUser(` or `requireAdmin(`.
    - Every route handler not in `PUBLIC_ROUTES = ["src/app/health/route.ts", "src/app/dev-images/[...key]/route.ts"]` does too.
    - The failure message names the file.
- [ ] **Step 2: Run** `pnpm test` and `pnpm test:db`. Expected: FAIL (missing modules; `src/app/page.tsx` has no `requireUser`).
- [ ] **Step 3: Implement**
  - `auth-schemas.ts`, `login.ts` and `users.ts`.
  - `loginAction(prev, formData)`:
    - Reads the IP from the first `x-forwarded-for` entry, or else `"unknown"`.
    - Calls `attemptLogin`.
    - On success, sets the cookie with the Global Constraints attributes and calls `redirect(redirectTo)`.
    - On failure, returns `{ error }` for the form to show.
  - `logoutAction`: deletes the session row and the cookie, then redirects to `/login`.
  - The route group move.
  - Add `await requireUser(routes.home)` to the home page.
- [ ] **Step 4: Implement `src/proxy.ts`.**
  - If the request has no `os_session` cookie, redirect to `/login?next=<path+search>`.
  - The `config.matcher` skips `login`, `health`, `dev-images`, `robots.txt`, `_next/static`, `_next/image`, `favicon.ico` and files with an extension.
  - `robots.ts` returns `{ rules: { userAgent: "*", disallow: "/" } }`.
  - `next.config.ts` `headers()` returns `[{ source: "/:path*", headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }] }]`.
- [ ] **Step 5: Implement `scripts/user-upsert.ts`.**
  - Parse the flags with `node:util` `parseArgs`.
  - Validate with `userUpsertInput`.
  - If stdin is not a TTY, read the password from stdin. Otherwise prompt twice with output muted.
  - Never print the password.
  - Exit code 1 with a short message on validation failure.
- [ ] **Step 6: Run** `pnpm test` and `pnpm test:db`. Expected: PASS.
  Then run `printf 'short\n' | pnpm user:upsert --role READER --email a@b.co --name A`. Expected: exit 1, with the minimum-length message and no stack trace.
- [ ] **Step 7: Build the e2e harness.**
  - `e2e/global-setup.ts`:
    - `resetTestDatabase()`, then `seed(db)`.
    - `upsertUser` for an ADMIN and a READER, each with a `randomBytes(18).toString("base64url")` password.
    - Write `e2e/.auth/accounts.json`.
  - `playwright.config.ts`:
    - `globalSetup`.
    - A `setup` project (`auth.setup.ts` logs in through the UI as the reader and saves `READER_STATE`).
    - The `w360`, `w768` and `w1280` projects depend on `setup` and use `storageState: READER_STATE`.
    - `webServer.env` = `{ DATABASE_URL: TEST_DATABASE_URL, NEXT_PUBLIC_CDN_URL: "http://localhost:3200/dev-images" }`.
    - Its `command` runs `pnpm exec next dev -p 3200`, as before.
  - The prisma connection is lazy, so the start order of global setup and the web server does not matter.
- [ ] **Step 8: Write `e2e/auth.spec.ts`.** It uses a fresh, logged-out context through `test.use({ storageState: { cookies: [], origins: [] } })`.
  - `/` and `/browse` redirect to `/login?next=…`.
  - A forged `os_session=abc` cookie still ends on `/login`.
  - A wrong password shows `messages.auth.invalid`.
  - A good login with `next=/browse` lands on `/browse`.
  - A good login with `next=//evil.example` lands on `/`.
  - Logout returns to `/login`, and `/` then redirects again.
  - `/robots.txt` contains `Disallow: /`.
  - The response to `/login` has header `x-robots-tag: noindex, nofollow`.
  - CSRF:
    - Load `/login` and collect the form's hidden `$ACTION_*` fields.
    - `page.request.post("/login", { multipart: {…fields, email, password}, headers: { Origin: "https://evil.example" } })`.
    - Expect no `set-cookie` containing `os_session`, and a status other than 303.
- [ ] **Step 9: Run** `pnpm e2e --project=w360 e2e/auth.spec.ts`. Expected: PASS. Then run `pnpm check`. Expected: PASS.
- [ ] **Step 10: Commit** (three commits)
  - `feat(auth): add login and logout with server-side session checks`
  - `feat(auth): add user:upsert command with prompted password`
  - `test(e2e): run against the test database with a logged-in reader`

### Task 3: Image URLs, dev placeholder images, 60-page chapter

**Files:**
- Create: `src/lib/image-url.ts`
- Modify: `src/lib/env-schema.ts` (add `NEXT_PUBLIC_CDN_URL: z.url()`), `vitest.config.mts` and `.github/workflows/ci.yml` (add the variable to the db test env)
- Create: `src/app/dev-images/[...key]/route.ts`, `src/server/dev-images/placeholder-svg.ts`
- Modify: `prisma/seed-data.ts` (`SeedChapter.pageCount?: number`; Last Lighthouse Keeper chapter 12 → `pageCount: 60`), `prisma/seed-core.ts` (use the override)
- Test: `src/lib/image-url.test.ts`, `src/lib/env-schema.test.ts`, `src/server/dev-images/placeholder-svg.test.ts`, `src/server/db/seed.db.test.ts` (adjust the counts)

**Interfaces:**
- Produces:
  - `imageUrl(key: string, base = process.env.NEXT_PUBLIC_CDN_URL): string`, which throws when `base` is empty.
  - `devImageKey = z.string().regex(/^seed\/[a-z0-9-]+\/\d+(\.\d+)?\/\d+\.webp$/)` in `src/lib/catalog-schemas.ts`.
  - `placeholderPageSvg({ width, height, label }): string`.

- [ ] **Step 1: Write the failing tests**
  - `image-url.test.ts`:
    - `imageUrl("seed/a/1/2.webp", "https://cdn.example/")` gives `"https://cdn.example/seed/a/1/2.webp"`.
    - A key with a space encodes its segment but keeps the `/`.
    - An empty base throws.
  - `env-schema.test.ts`: a missing `NEXT_PUBLIC_CDN_URL` fails, and the error does not contain the value.
  - `placeholder-svg.test.ts`:
    - The output starts with `<svg`, has `width="800" height="1234"` and contains the label.
    - A label `"<script>"` comes out escaped.
  - The seed DB test: chapter 12 of `the-last-lighthouse-keeper` has 60 pages at positions 1..60.
    - Update the total page count to the new value printed by the seed.
    - Keep the other per-chapter bounds of 8–20 for chapters without an override.
- [ ] **Step 2: Run** `pnpm test` and `pnpm test:db`. Expected: FAIL.
- [ ] **Step 3: Implement**
  - The route handler:
    - Return 404 when `process.env.NODE_ENV !== "development"`.
    - Join `params.key`, validate it with `devImageKey` (404 on failure), and look up `db.page.findFirst({ where: { imageKey } })` (404 if missing).
    - Return the SVG with `Content-Type: image/svg+xml` and `Cache-Control: public, max-age=31536000, immutable`.
  - Add `NEXT_PUBLIC_CDN_URL=http://localhost:3000/dev-images` to the local `.env`, which is not tracked. `.env.example` already lists the variable with an empty value.
- [ ] **Step 4: Run** `pnpm test`, `pnpm test:db` and `pnpm db:seed`. Expected: PASS, and the seed summary shows the new page count.
  Then, with `pnpm dev` running, `curl -s -o /dev/null -w "%{http_code} %{content_type}" localhost:3000/dev-images/seed/the-last-lighthouse-keeper/12/60.webp`. Expected: `200 image/svg+xml`. The same URL ending `61.webp` gives `404`.
- [ ] **Step 5: Commit**
  - `feat(images): build image URLs from the CDN base and serve dev placeholders`
  - `feat(db): seed a 60-page chapter for reader testing`

### Task 4: Home, browse and search from the database

**Files:**
- Create: `src/lib/card-title.ts` (move `CardTitle` and `HomeRow` here, plus `visibleRows` and the `toCardTitle` mapper), `src/lib/reading-progress.ts`
- Delete: `src/lib/placeholder/titles.ts` (and its test, if any)
- Modify: `src/components/cover-card.tsx` (optional `href` prop; default `routes.title(slug)`), `content-row.tsx`, `featured-hero.tsx` (take `TitleSummary`)
- Create: `src/components/continue-row.tsx` (client), `src/components/title-grid.tsx`, `src/components/browse-filters.tsx`, `src/components/search-form.tsx`
- Modify: `src/server/catalog/queries.ts` (add `listGenres()`)
- Modify: `src/app/(site)/page.tsx`
- Create: `src/app/(site)/browse/page.tsx`, `src/app/(site)/search/page.tsx`, `src/app/(site)/not-found.tsx`
- Modify: `src/lib/routes.ts` (`browse` and `search` builders with query params; `chapter`)
- Modify: `src/messages/vi.ts` (`browse`, `search`, `notFound`)
- Modify: `e2e/home.spec.ts` (English seed titles)
- Create: `e2e/catalog.spec.ts`
- Test: `src/lib/reading-progress.test.ts`, `src/lib/card-title.test.ts`, `src/lib/routes.test.ts`, `src/server/catalog/queries.db.test.ts`

**Interfaces:**
- Consumes:
  - `listTitles`, `searchTitles` and `getTitleBySlug` (Phase 2); `TitleSummary`; `Paged<T> = { items: T[]; nextCursor: string | null }`.
  - `requireUser` (Task 1).
- Produces:
  - `listGenres(): Promise<{ slug: string; name: string }[]>`, ordered by name, only genres with at least one visible title.
  - `toCardTitle(t: TitleSummary): CardTitle`.
  - `routes.browseWith({ type?, genre?, cursor? })`, `routes.searchWith(q, cursor?)`, `routes.chapter(slug, number, page?)` → `/titles/<slug>/chapters/<n>` plus `#page-<p>` when `page` is given.
  - `reading-progress.ts`:
    - `ProgressEntry = { titleName: string; type: "COMIC" | "VIDEO"; chapterNumber: number; page: number; updatedAt: number }`
    - `PROGRESS_STORAGE_KEY = "os.progress.v1"`, `PROGRESS_MAX_ENTRIES = 50`
    - `parseProgress(raw: string | null): Record<string, ProgressEntry>`
    - `upsertProgress(all, slug, entry): Record<string, ProgressEntry>`, which keeps the newest `PROGRESS_MAX_ENTRIES` by `updatedAt`
    - `recentProgress(all): { slug: string; entry: ProgressEntry }[]`, newest first
    - `readProgress()` and `writeProgress()`, the localStorage wrappers. Both swallow storage errors (private mode or full storage).

- [ ] **Step 1: Write the failing tests**
  - `reading-progress.test.ts`:
    - `parseProgress` returns `{}` for `null`, `"{"`, `"null"`, `"[]"` and `'{"a":{"page":"x"}}'`.
    - It drops only the invalid entries of a mixed object.
    - `upsertProgress` with 51 entries keeps the newest 50.
    - `recentProgress` is ordered by `updatedAt` desc.
  - `card-title.test.ts`: `toCardTitle` maps `latestNumber: null` to a card with no number, and `visibleRows` is unchanged.
  - `routes.test.ts`:
    - `routes.chapter("lantern-street", 2.5, 7)` gives `"/titles/lantern-street/chapters/2.5#page-7"`.
    - `routes.browseWith({ type: "COMIC", genre: "fantasy" })` gives `"/browse?type=COMIC&genre=fantasy"`.
    - `routes.searchWith("a b")` gives `"/search?q=a+b"`.
  - `queries.db.test.ts`: `listGenres` excludes a genre linked only to the DRAFT title.
- [ ] **Step 2: Run** `pnpm test` and `pnpm test:db`. Expected: FAIL.
- [ ] **Step 3: Implement** the library code and `listGenres`. Run the tests. Expected: PASS.
- [ ] **Step 4: Build the pages.** Each page starts with `await requireUser(<its path>)`.
  - Home:
    - The featured title is the first item of `listTitles({ type: "COMIC", limit: 1 })`.
    - Rows: "Đọc tiếp" (`ContinueRow`, client, from `readProgress()`, hidden when empty, links to `routes.chapter(slug, chapterNumber, page)`), "Mới cập nhật" (comics, 12) and "Video mới" (videos, 12).
  - Browse:
    - Reads `searchParams.type`, `genre` and `cursor`. Invalid values are dropped rather than raising an error.
    - Shows the filter chips, the grid, and a "Trang sau" link when `nextCursor` is set.
  - Search:
    - A GET form with `q`. An empty or symbol-only `q` shows a prompt and runs no query.
    - Shows results with "Trang sau", and `EmptyState` when nothing matches.
  - Delete `src/lib/placeholder/`.
- [ ] **Step 5: Write `e2e/catalog.spec.ts`:**
  - Searching `LANTERN` finds "Lantern Street", and searching `lantern` finds the same.
  - Searching `Unpublished` finds nothing.
  - Browse with `type=VIDEO` shows only video cards.
  - Clicking "Trang sau" on browse shows different titles.
  - The home page loads with `localStorage["os.progress.v1"] = "{"` set through `page.addInitScript`, with no error overlay.
  - Update `e2e/home.spec.ts` to use "The Lantern Keepers' Long Winter Journey Across the Silent Sea" as the long title, and real seed names elsewhere.
- [ ] **Step 6: Run** `pnpm e2e`. Expected: all projects PASS. Then `pnpm check`. Expected: PASS.
- [ ] **Step 7: Commit**
  - `feat(catalog): show home, browse and search from the database`
  - `feat(reader): keep reading progress in localStorage`
  - `test(e2e): cover search, browse and home with seed data`

### Task 5: Comic details page

**Files:**
- Create: `src/app/(site)/titles/[slug]/page.tsx`, `src/components/chapter-list.tsx`, `src/components/resume-button.tsx` (client)
- Modify: `src/messages/vi.ts` (`titleDetail`: `readFromStart`, `continueChapter`, `chapters`, `episodes`, `ageRating` labels, `rights`, `videoSoon`)
- Create: `e2e/title.spec.ts`

**Interfaces:**
- Consumes:
  - `getTitleBySlug(slug): Promise<TitleDetail | null>`.
  - `routes.chapter` and `readProgress` (Task 4).
- Produces:
  - `ResumeButton({ slug, firstNumber })`. With progress for this slug, it shows "Đọc tiếp chương N" linking to the saved page. Otherwise it shows "Đọc từ đầu", linking to `firstNumber`.

- [ ] **Step 1: Write `e2e/title.spec.ts`** (failing):
  - `/titles/lantern-street` shows the name, the genres, the rights note text and an age rating label.
  - It lists chapters 1–7 and 2.5, ordered by number ascending.
  - "Đọc từ đầu" goes to chapter 1.
  - With progress seeded for `lantern-street` chapter 3 page 4, the button says "Đọc tiếp chương 3" and goes to `/titles/lantern-street/chapters/3#page-4`.
  - `/titles/unpublished-draft` and `/titles/nope` show the Vietnamese 404.
  - A video title lists its episodes, and they are not links.
- [ ] **Step 2: Run** `pnpm e2e --project=w360 e2e/title.spec.ts`. Expected: FAIL.
- [ ] **Step 3: Implement the page.**
  - `await requireUser(routes.title(slug))`.
  - `notFound()` when the query returns null.
  - Cover via `PlaceholderCover` when `coverKey` is null, else `imageUrl`.
- [ ] **Step 4: Run** the e2e spec, then `pnpm check`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(catalog): add the title details page with resume button`.

### Task 6: Vertical reader

**Files:**
- Create: `src/lib/reader-config.ts`
- Create: `src/app/(reader)/layout.tsx` (no header or bottom nav; keeps the skip link target `#main`)
- Create: `src/app/(reader)/titles/[slug]/chapters/[number]/page.tsx`, `loading.tsx`, `not-found.tsx`
- Create: `src/components/reader/reader.tsx` (client root), `reader-page-image.tsx`, `reader-bars.tsx`, `chapter-sheet.tsx`, `width-setting.tsx`
- Create: `src/components/ui/sheet.tsx` (via `pnpm dlx shadcn@latest add sheet`)
- Create: `src/lib/reader-width.ts`
- Modify: `src/messages/vi.ts` (`reader`: `prevChapter`, `nextChapter`, `chapterList`, `width`, `widthNarrow`, `widthMedium`, `widthFull`, `retry`, `imageFailed`, `endOfChapter`, `firstChapter`, `lastChapter`)
- Create: `e2e/reader.spec.ts`
- Test: `src/lib/reader-width.test.ts`

**Interfaces:**
- Consumes:
  - `getChapter({ titleSlug, number }): Promise<ChapterWithPages | null>`, which throws `ZodError` on a bad number.
  - `imageUrl`, `routes.chapter`, `readProgress`/`writeProgress`/`upsertProgress` (Task 4).
- Produces:
  - `reader-config.ts`: `READER_EAGER_PAGES = 2`, `READER_PRELOAD_AHEAD = 3`, `READER_PRELOAD_MARGIN = "100% 0px"`, `READER_PROGRESS_SAVE_MS = 1000`, `READER_BARS_HIDE_AFTER_PX` (= one viewport, computed at runtime).
  - `reader-width.ts`:
    - `READER_WIDTHS = { narrow: "max-w-xl", medium: "max-w-3xl", full: "max-w-none" } as const`
    - `ReaderWidth = keyof typeof READER_WIDTHS`
    - `READER_WIDTH_KEY = "os.reader.width.v1"`
    - `parseReaderWidth(raw: string | null): ReaderWidth`, which defaults to `"medium"`
  - Each page image has `id="page-<position>"` and `data-testid="reader-page"`.

- [ ] **Step 1: Write the failing unit test** `reader-width.test.ts`: `parseReaderWidth` returns `"medium"` for `null`, `"huge"` and `""`, and returns the value itself for the three valid keys.
- [ ] **Step 2: Write the failing `e2e/reader.spec.ts`.**
  - **Layout:**
    - On `/titles/the-last-lighthouse-keeper/chapters/12`, there are 60 `reader-page` images.
    - Each `<img>` has `width` and `height` attributes that match the seed, and no horizontal scroll at 360 px.
  - **No layout jumps (Done-when):**
    - Use the CDP session to call `Network.emulateNetworkConditions` with `{ latency: 150, downloadThroughput: 1.6e6/8, uploadThroughput: 750e3/8 }` (Chrome's "Fast 4G"-like profile).
    - Install a `PerformanceObserver` for `layout-shift` through `addInitScript`, summing values where `!hadRecentInput`.
    - Scroll through the whole chapter in steps of 1 viewport, 300 ms apart.
    - Assert that the CLS sum is `< 0.01`.
  - **Lazy loading and preload:**
    - Right after load, page 30's `img.complete` is false and its request has not been made (track requests with `page.on("request")`).
    - After scrolling page 10 into view, the requests for pages 11–13 have been made.
  - **Retry:**
    - `page.route` aborts the first request for `…/12/5.webp` and lets later ones through.
    - Scroll to page 5. The retry button `messages.reader.retry` shows. Click it, and the image loads (`naturalWidth > 0`).
  - **Navigation:**
    - On chapter 2 of `lantern-street`, `ArrowRight` goes to chapter 2.5 and `ArrowLeft` back to chapter 2.
    - On chapter 1, the previous control is disabled.
    - The chapter-list sheet opens, shows chapter 2.5, and clicking it navigates.
  - **Width:**
    - Choose "Hẹp". After a reload, the page column still has class `max-w-xl`.
  - **Progress:**
    - Scroll to page 6 of `lantern-street` chapter 3 and wait 1.2 s.
    - Go home. "Đọc tiếp" shows "Lantern Street", and its link ends with `/chapters/3#page-6`.
    - Opening it scrolls page 6 into view.
  - **Corrupt storage:**
    - With `os.progress.v1 = "{"` and `os.reader.width.v1 = "huge"`, the reader loads with width medium and no error.
  - **Odd numbers:**
    - `/chapters/12.50` shows chapter 12.
    - `/chapters/abc`, `/chapters/-1` and `/chapters/99` show the Vietnamese 404 with status 404.
  - **Draft chapter:**
    - `/titles/wind-knight/chapters/7` (DRAFT) shows the 404.
- [ ] **Step 3: Run** `pnpm test` and `pnpm e2e --project=w360 e2e/reader.spec.ts`. Expected: FAIL.
- [ ] **Step 4: Implement the reader.**
  - **Server page:**
    - `await requireUser(path)`.
    - Call `getChapter`. A `ZodError` or null becomes `notFound()`.
    - Pass plain data to `<Reader>`.
  - **Image component (`ReaderPageImage`):**
    - Plain `<img>` with `w-full h-auto`, `width`/`height` attributes, `decoding="async"`, and `loading` and `fetchPriority` set by the loading decisions.
    - On error, it keeps the box (the same aspect ratio) and shows the retry button. A click sets `src` to the URL with `?retry=<n>` added.
  - **Preload:** one `IntersectionObserver` with `rootMargin = READER_PRELOAD_MARGIN` marks the eager set.
  - **Bars:** they follow scroll direction. Tapping the page area toggles them. They are `fixed` and overlay the pages without changing layout height.
  - **Keyboard:** a listener on `window`.
  - **Width:** read from localStorage after mount. Show the medium width first, so the server render and the first client render match.
  - **Progress:** the top visible page is found by the same observer, and `writeProgress` is throttled to `READER_PROGRESS_SAVE_MS`. On mount, if `location.hash` matches `#page-N`, scroll that element into view.
- [ ] **Step 5: Run** the reader spec on all three viewport projects, then `pnpm check`. Expected: PASS. Record the measured CLS value in the ledger.
- [ ] **Step 6: Commit**
  - `feat(reader): add vertical chapter reader with lazy loading and preload`
  - `feat(reader): add chapter navigation, width setting and image retry`
  - `test(e2e): verify reader layout stability on throttled 4G`

### Task 7: Phase wrap-up

**Files:**
- Modify: `PLAN.md` (tick the Phase 3 tasks whose checks passed; add the date note)
- Modify: `docs/superpowers/specs/2026-12-22-comic-video-site-design.md` only if a ruling changed a spec fact (e.g. the custom auth library choice)
- Modify: `PLAN.md`: add a short "First accounts" section on running `pnpm user:upsert` for the ADMIN and READER accounts

- [ ] **Step 1: Run the full gate**
  `pnpm install --frozen-lockfile && pnpm check && pnpm test:db && pnpm e2e`. Expected: all exit 0. Copy the test totals into the ledger.
- [ ] **Step 2: Manual check of the Done-when line**
  - `pnpm dev`, then open `/` in a private window. It redirects to `/login`.
  - Log in with the account from `pnpm user:upsert`.
  - Open the 60-page chapter on a phone-sized window with DevTools "Fast 4G". No visible jumps.
- [ ] **Step 3: Tick `PLAN.md`. Commit** `docs: mark Phase 3 complete`.
