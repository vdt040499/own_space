# Phase 2: Data and Catalog Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A PostgreSQL schema with migrations and original seed data, plus server-side catalog queries (list, title by slug, chapter with pages, accent-insensitive search) with cursor pagination that never return draft content.

**Architecture:** Prisma 7 (`prisma-client` generator, output in `src/generated/prisma`, `@prisma/adapter-pg`) behind one server-only client in `src/server/db`. Catalog reads live in `src/server/catalog`, validate input with Zod schemas from `src/lib`, and apply one shared visibility rule. Search matches `Title.searchText` (lowercase, no accents, built by `normalizeVietnamese()`) with `contains`, backed by a `pg_trgm` GIN index. Database tests run in a separate Vitest project against a `_test` database.

**Tech Stack:** Prisma 7.10.1 (`prisma`, `@prisma/client`, `@prisma/adapter-pg`), PostgreSQL 19 (Docker), Zod 4, Vitest 5, tsx, dotenv.

**Spec:** `docs/superpowers/specs/2026-12-22-comic-video-site-design.md` sections 6 and 7 (Phase 2). Task list source: `PLAN.md` Phase 2.

## Global Constraints

- Pin Prisma packages to **7.10.1**. The npm `latest` tag of `prisma` points at 8.0.0-rc.45 (a release candidate); do not use it.
- Facts from the Prisma 7 docs this plan relies on: generator `provider = "prisma-client"` with a required `output`; datasource URL lives in `prisma.config.ts`, not `schema.prisma`; Prisma does not load `.env` (use `import "dotenv/config"`); `env()` throws when a variable is missing, even for `prisma generate`; seed is `migrations.seed` in `prisma.config.ts` and is never run automatically; `migrate dev` does not run `generate`.
- `prisma.config.ts` reads `process.env.DATABASE_URL ?? ""` (not `env()`), so `prisma generate` works in CI without a database.
- `src/generated/` is git-ignored. `"postinstall": "prisma generate"` keeps it present after every install (CI included).
- Store object keys, never URLs. Chapter numbers are `Decimal(7,2)`.
- Visibility rule (spec "draft content never appears"): a title is visible only when `status = PUBLISHED`; a chapter or episode only when it is `PUBLISHED` **and** its title is visible. Every catalog query uses the shared rule; none writes its own `status` filter.
- A title cannot be `PUBLISHED` without a non-blank `rightsNote` and an `ageRating` (content rule). Enforced by a database CHECK constraint, not only in code.
- All catalog inputs are validated with Zod schemas from `src/lib/catalog-schemas.ts`.
- Seed content is original. Rights note for seed titles: `"Tác phẩm gốc của Own Space (dữ liệu mẫu)"`.
- Database tests only ever reset a database whose name ends in `_test`.
- New dependencies (reason in each commit): `prisma` (dev, CLI and migrations), `@prisma/client` + `@prisma/adapter-pg` (database client), `dotenv` (Prisma CLI does not load `.env`), `tsx` (dev, runs the TypeScript seed).
- Node 26.15.1, pnpm 12.30.1. `pnpm check` stays green; DB tests run with `pnpm test:db`.

**Decisions made by this plan (owner may override):**
- `AgeRating` enum: `ALL`, `AGE_13`, `AGE_16`, `AGE_18`.
- Lists are ordered newest first (`publishedAt desc, id desc`); the cursor is the last item's `id`. Default page size 24, max 50.
- Search is substring match on `searchText` (ordered like lists). Relevance ranking is left for later.
- The URL form of a chapter number is its canonical decimal string (`10`, `10.5`); `10.50` resolves to the same chapter.
- Seed page images use keys `seed/<slug>/<chapter>/<position>.webp` that do not exist in storage yet; Phase 3 decides how the reader shows them before Phase 4 uploads exist.
- If Prisma 7 migrations fail on PostgreSQL 19, switch `docker-compose.yml` to `postgres:18-alpine` (Phase 0 ruling) and record it.

## Review Focus

1. Search text containing LIKE wildcards (`%`, `_`, `\`) must never act as a wildcard: a query made only of them returns nothing, not every title. Test in Task 5.
2. Chapter numbers from the URL in odd forms (`10.50`, `010.5`, `-1`, `1e2`, `abc`, `10.555`): canonical equivalents resolve, the rest are rejected by validation, none crashes. Test in Task 5.
3. Running DB tests with `TEST_DATABASE_URL` pointing at a database whose name does not end in `_test` must stop before anything is reset. Test in Task 2.
4. Running the seed twice must not duplicate rows, and must not touch titles whose slugs are not seed slugs. Test in Task 4.
5. A search query that is only punctuation or whitespace returns no results (not every title); one over 100 characters is rejected. Test in Task 5.

---

### Task 1: `normalizeVietnamese()` (owner writes the body)

**Files:**
- Create: `src/lib/vietnamese.ts`, `src/lib/vietnamese.test.ts`

**Interfaces:**
- Produces: `normalizeVietnamese(input: string): string` — lowercase, Vietnamese diacritics removed (`đ`/`Đ` → `d`), every run of characters other than `a-z0-9` becomes one space, trimmed. Used for `Title.searchText` and for search input.

- [ ] **Step 1: Write the failing tests** in `vietnamese.test.ts`:

```ts
it.each([
  ["Truyện Đặc Sắc Hữu Nghị", "truyen dac sac huu nghi"],
  ["ĐÀ LẠT", "da lat"],
  ["  Mèo   Mun  ", "meo mun"],
  ["Võ Sĩ: Gió Bấc!", "vo si gio bac"],
  ["Chương 10.5", "chuong 10 5"],
  ["Robot Nhỏ và Cây Xoài", "robot nho va cay xoai"],
  ["Truye\u0302\u0323n", "truyen"], // decomposed input
  ["", ""],
  ["!!! ...", ""],
])("normalizes %j to %j", (input, expected) => {
  expect(normalizeVietnamese(input)).toBe(expected);
});
```

- [ ] **Step 2: Create the stub** `export function normalizeVietnamese(input: string): string { throw new Error("TODO(owner)"); }` with a JSDoc describing the rules above. Run `pnpm test src/lib/vietnamese`. Expected: 9 failed, "TODO(owner)".
- [ ] **Step 3: Stop and hand over to the owner** (PLAN.md: "I will write this one"). Explain the trade-offs: Unicode `NFD` + removing combining marks `U+0300–U+036F` handles every tone mark, but `đ` is a separate letter that `NFD` does not split. Wait for the owner's implementation.
- [ ] **Step 4: Run** `pnpm test`. Expected: all pass. If not, report failures to the owner instead of rewriting their code.
- [ ] **Step 5: Commit** `feat(search): add normalizeVietnamese for accent-insensitive search` (author: owner's code).

### Task 2: Prisma setup, database client, test database and health ping

**Files:**
- Create: `prisma.config.ts`, `prisma/schema.prisma` (generator + datasource only), `src/server/db/client.ts`, `src/server/db/health.ts`, `test/db-global-setup.ts`, `test/test-database.ts`, `test/test-database.test.ts`, `test/server-only-stub.ts`
- Modify: `package.json`, `pnpm-workspace.yaml` (allow Prisma build scripts if install says they are blocked), `.gitignore` (`/src/generated/`), `.env.example` (`TEST_DATABASE_URL=`), `vitest.config.mts`, `src/app/health/route.ts`, `src/app/health/route.test.ts`, `eslint.config.mjs` and `.prettierignore` (ignore `src/generated/**`)

**Interfaces:**
- Produces `db` (`PrismaClient`, from `@/generated/prisma/client`) in `src/server/db/client.ts`: `import "server-only"`, adapter `new PrismaPg({ connectionString: env.DATABASE_URL, connectionTimeoutMillis: DB_CONNECT_TIMEOUT_MS })` with `DB_CONNECT_TIMEOUT_MS = 5000` exported from the same file (the `pg` default is 0, meaning wait forever, so `/health` would hang when the database is down), one instance reused across dev hot reloads via `globalThis`.
- Produces `checkDatabase(): Promise<boolean>` in `src/server/db/health.ts`: runs `SELECT 1`, returns `false` on any error (never throws, never logs the URL).
- `GET /health`: `200 {"status":"ok"}` when the database answers, `503 {"status":"unavailable"}` otherwise; `Cache-Control: no-store` in both.
- Produces `assertTestDatabaseUrl(url: string | undefined): string` in `test/test-database.ts`: returns the URL when its database name ends in `_test`, otherwise throws naming the problem (not the URL's password).
- Vitest projects: `unit` (`src/**/*.test.ts`, excluding `**/*.db.test.ts`; plus `test/**/*.test.ts`) and `db` (`src/**/*.db.test.ts`, `globalSetup: test/db-global-setup.ts`, `fileParallelism: false`, env from `.env` via Vite `loadEnv` with `DATABASE_URL` replaced by `TEST_DATABASE_URL`). Both alias `server-only` to `test/server-only-stub.ts`.
- `test/db-global-setup.ts`: `assertTestDatabaseUrl`, then `prisma migrate reset --force` with `DATABASE_URL` set to the test URL.
- Scripts: `"test": "vitest run --project unit"`, `"test:db": "vitest run --project db"`, `"postinstall": "prisma generate"`, `"db:migrate": "prisma migrate dev"`, `"db:seed": "prisma db seed"`.

- [ ] **Step 1: Install** `prisma@7.10.1 tsx` (dev) and `@prisma/client@7.10.1 @prisma/adapter-pg@7.10.1 dotenv`. If pnpm reports blocked build scripts for Prisma packages, allow exactly those in `pnpm-workspace.yaml` and say which.
- [ ] **Step 2: Write** `prisma.config.ts` (`import "dotenv/config"`, schema path, `migrations: { path: "prisma/migrations", seed: "tsx prisma/seed.ts" }`, `datasource.url` per Global Constraints) and `schema.prisma` with the generator (`provider = "prisma-client"`, `output = "../src/generated/prisma"`) and `datasource db { provider = "postgresql" }`. Run `pnpm prisma generate`. Expected: client generated in `src/generated/prisma`.
- [ ] **Step 3: Write the failing tests** `test/test-database.test.ts`: `assertTestDatabaseUrl("postgresql://a:b@localhost:5432/comic_video_test")` returns it; `".../comic_video"` throws `/_test/`; `undefined` throws `/TEST_DATABASE_URL/`; the thrown message for `"postgresql://a:secretpw@localhost/x"` does not contain `secretpw`. And in `route.test.ts`, mock `@/server/db/health`: `checkDatabase` resolving `true` → 200 ok; resolving `false` → 503 `{ status: "unavailable" }` with `no-store`.
- [ ] **Step 4: Run** `pnpm test`. Expected: the new tests FAIL (module missing / 200 instead of 503).
- [ ] **Step 5: Implement** `test/test-database.ts`, `client.ts`, `health.ts`, the `/health` change, the Vitest projects and global setup, scripts, ignores, `.env.example`, and add `TEST_DATABASE_URL` (database `comic_video_test` on the same container) to the local `.env`.
- [ ] **Step 6: Run** `pnpm check`. Expected: exit 0.
- [ ] **Step 7: Verify the live ping:** `pnpm dev`, `curl -i localhost:3000/health` → 200; `pnpm db:down`, curl again → 503 `{"status":"unavailable"}`; `pnpm db:up`. Stop the dev server you started.
- [ ] **Step 8: Commit** `feat(db): add Prisma 7 client, test database harness and DB health check`.

### Task 3: Schema, first migration and database constraints

**Files:**
- Modify: `prisma/schema.prisma`
- Create: `prisma/migrations/<timestamp>_init/migration.sql` (generated, then edited), `src/server/db/constraints.db.test.ts`

**Interfaces:**
- Produces the models of spec section 6, Prisma default naming:
  - enums `Role { ADMIN READER }`, `TitleType { COMIC VIDEO }`, `ContentStatus { DRAFT PROCESSING READY PUBLISHED FAILED }`, `AgeRating { ALL AGE_13 AGE_16 AGE_18 }`.
  - `User` (id cuid, email unique, passwordHash, displayName, role, createdAt).
  - `Title` (id, type, name, slug unique, description default `""`, coverKey?, ageRating?, rightsNote?, status default DRAFT, searchText, publishedAt?, createdAt, updatedAt; `@@index([status, publishedAt])`; `@@index([searchText(ops: raw("gin_trgm_ops"))], type: Gin)`).
  - `Genre` (id, name unique, slug unique), `TitleGenre` (`@@id([titleId, genreId])`, cascade on delete).
  - `Chapter` (id, titleId, number `Decimal @db.Decimal(7, 2)`, name?, status, error?, publishedAt?, timestamps; `@@unique([titleId, number])`; cascade).
  - `Page` (id, chapterId, position, imageKey, width, height; `@@unique([chapterId, position])`; cascade).
  - `Episode` (id, titleId, number Int, name?, bunnyVideoId? unique, durationSec?, status, error?, publishedAt?, timestamps; `@@unique([titleId, number])`; cascade).
- Hand-edited SQL in the init migration: `CREATE EXTENSION IF NOT EXISTS pg_trgm;` placed before the GIN index; `CHECK` constraint `Title_publish_requires_rights_and_rating` (`status <> 'PUBLISHED' OR (btrim(coalesce("rightsNote", '')) <> '' AND "ageRating" IS NOT NULL)`); `CHECK` `Page_positive_size` (`width > 0 AND height > 0 AND position >= 1`); `CHECK` `Chapter_positive_number` (`number > 0`).

- [ ] **Step 1: Write the failing tests** `constraints.db.test.ts` (each test cleans the tables it uses):
  - publishing a title with `rightsNote: null` fails with a constraint error; with `rightsNote: "  "` fails; with `ageRating: null` fails; with both set succeeds.
  - a `DRAFT` title with neither succeeds.
  - a page with `width: 0` fails; chapter `number: 0` fails.
  - a second chapter with the same `(titleId, number)` fails; `10.5` and `10.50` count as the same number.
  - `SELECT indexdef FROM pg_indexes WHERE indexname LIKE 'Title_searchText%'` contains `gin_trgm_ops`.
- [ ] **Step 2: Run** `pnpm test:db`. Expected: FAIL (tables do not exist).
- [ ] **Step 3: Write the models**, run `pnpm prisma migrate dev --create-only --name init`, add the SQL above to the generated file, then `pnpm prisma migrate dev` and `pnpm prisma generate`. If migrate fails on PostgreSQL 19, apply the fallback from Global Constraints.
- [ ] **Step 4: Check for drift:** `pnpm prisma migrate dev --create-only --name drift_check`. Expected: no new migration ("Already in sync" / no changes). Delete any empty folder it made.
- [ ] **Step 5: Run** `pnpm test:db && pnpm check`. Expected: all pass.
- [ ] **Step 6: Commit** `feat(db): add catalog schema with publish and size constraints`.

### Task 4: Original seed data

**Files:**
- Create: `prisma/seed.ts`, `prisma/seed-data.ts`, `src/server/db/seed.db.test.ts`

**Interfaces:**
- Consumes: `normalizeVietnamese` (Task 1), schema (Task 3).
- Produces `seed(db: PrismaClient): Promise<SeedSummary>` exported from `prisma/seed.ts` (the file also runs it when executed directly, and refuses when `NODE_ENV === "production"`). `type SeedSummary = { titles: number; chapters: number; pages: number; episodes: number }`.
- Upserts by natural keys only (genre slug, title slug, `(titleId, number)`); pages of a seeded chapter are replaced. `searchText = normalizeVietnamese(name)`.
- `seed-data.ts` content (original, reusing the names in `src/lib/placeholder/titles.ts`): the 9 comics and 6 videos `PUBLISHED`, `ageRating: ALL`, the seed rights note; each comic 3–12 published chapters including one `x.5` chapter somewhere, 8–20 pages each (`width 800`, height 1100–1400); each video 1–6 published episodes. Visibility fixtures: one `DRAFT` title `"Bản Nháp Chưa Công Bố"` with a `PUBLISHED` chapter; one published comic that also has a `DRAFT` chapter and a `PROCESSING` chapter.

- [ ] **Step 1: Write the failing tests** `seed.db.test.ts`: after `seed(db)` the summary counts match the database counts; running `seed(db)` twice leaves every count unchanged; a title with slug `"not-a-seed-title"` created before the second run is unchanged after it; every seeded title's `searchText` equals `normalizeVietnamese(name)`; the draft fixture title exists with `status: DRAFT`.
- [ ] **Step 2: Run** `pnpm test:db`. Expected: FAIL (module missing).
- [ ] **Step 3: Implement** `seed-data.ts` and `seed.ts`.
- [ ] **Step 4: Run** `pnpm test:db`, then `pnpm db:seed` twice against the dev database. Expected: tests pass; both seed runs print the same summary.
- [ ] **Step 5: Commit** `feat(db): add idempotent original seed data`.

### Task 5: Catalog queries with visibility, cursor pagination and search

**Files:**
- Create: `src/lib/catalog-schemas.ts`, `src/lib/catalog-schemas.test.ts`, `src/server/catalog/visibility.ts`, `src/server/catalog/queries.ts`, `src/server/catalog/queries.db.test.ts`

**Interfaces:**
- Produces in `src/lib/catalog-schemas.ts` (Zod, with exported `z.input`/`z.output` types):
  - `PAGE_SIZE = { default: 24, max: 50 }`, `SEARCH_MAX_LENGTH = 100`.
  - `listTitlesInput`: `{ type?: "COMIC" | "VIDEO"; genre?: slug; cursor?: string (1–64 chars); limit?: int 1..50 }`.
  - `searchInput`: `{ q: string (max 100); cursor?; limit? }`.
  - `chapterRefInput`: `{ titleSlug: slug; number: string matching /^\d{1,5}(\.\d{1,2})?$/ }`.
  - `slug`: `/^[a-z0-9]+(?:-[a-z0-9]+)*$/`, max 120.
  - Output types: `TitleSummary = { slug; name; type; coverKey: string | null; ageRating; genres: string[]; latestNumber: number | null }`, `TitleDetail = TitleSummary & { description; rightsNote; chapters: { number: number; name: string | null }[]; episodes: { number: number; name: string | null }[] }`, `ChapterWithPages = { titleSlug; titleName; number: number; name: string | null; pages: { imageKey; width; height; position }[]; prevNumber: number | null; nextNumber: number | null }`, `Paged<T> = { items: T[]; nextCursor: string | null }`.
- Produces in `src/server/catalog/visibility.ts`: `visibleTitle` (`Prisma.TitleWhereInput`), `visibleChapter` (`Prisma.ChapterWhereInput`, includes `title: visibleTitle`), `visibleEpisode`.
- Produces in `src/server/catalog/queries.ts` (server-only, each parses its input first and throws `ZodError` on invalid input):
  - `listTitles(input: z.input<typeof listTitlesInput>): Promise<Paged<TitleSummary>>`
  - `searchTitles(input: z.input<typeof searchInput>): Promise<Paged<TitleSummary>>` — `normalizeVietnamese(q)`; empty → `{ items: [], nextCursor: null }` without querying; otherwise `searchText contains` the normalized text.
  - `getTitleBySlug(slug: string): Promise<TitleDetail | null>` — visible chapters/episodes ascending.
  - `getChapter(input: z.input<typeof chapterRefInput>): Promise<ChapterWithPages | null>` — pages by position; prev/next among visible chapters only.
  - Pagination: `take: limit + 1`, `orderBy: [{ publishedAt: "desc" }, { id: "desc" }]`, Prisma `cursor: { id }` with `skip: 1`; `nextCursor` is the last returned item's id when an extra row exists.

- [ ] **Step 1: Write the failing unit tests** `catalog-schemas.test.ts`: `chapterRefInput` accepts `"10"`, `"10.5"`, `"10.50"`, `"010.5"`; rejects `"-1"`, `"1e2"`, `"abc"`, `"10.555"`, `""`; `searchInput` rejects a 101-character `q`; `listTitlesInput` rejects `limit: 0` and `limit: 51`, defaults `limit` to 24; `slug` rejects `"Bad Slug"`.
- [ ] **Step 2: Write the failing DB tests** `queries.db.test.ts` (seed once in `beforeAll` with `seed(db)`, plus the extra rows each test needs):
  - Visibility: the draft fixture title is absent from `listTitles`, `searchTitles({ q: "ban nhap" })` and `getTitleBySlug`; `getChapter` for its published chapter is `null`; the published comic's draft and processing chapters are absent from `getTitleBySlug().chapters` and `getChapter` returns `null` for them; `prevNumber`/`nextNumber` skip them.
  - Lists: `type: "VIDEO"` returns only videos; `genre` filter returns only titles in that genre; paging with `limit: 4` until `nextCursor` is `null` returns every visible title exactly once, newest first; an unknown cursor id returns an empty page without throwing.
  - Search: `"dac sac"`, `"ĐẶC SẮC"` and `"Đặc Sắc"` each find "Truyện Đặc Sắc Hữu Nghị"; `"%"`, `"_"`, `"\\"`, `"%%"` and `"!!!"` each return no items (they normalize to an empty query); `"meo%mun"` finds "Mèo Mun Tiệm Bánh" (the `%` became a space, not a wildcard).
  - Chapters: pages come back ordered by `position`; the `x.5` chapter is found by `"x.5"` and `"x.50"`; a missing number returns `null`.
- [ ] **Step 3: Run** `pnpm test && pnpm test:db`. Expected: FAIL (modules missing).
- [ ] **Step 4: Implement** `catalog-schemas.ts`, `visibility.ts`, `queries.ts`. `normalizeVietnamese` turns `%`, `_` and `\` into spaces, so they never reach SQL; do not add separate escaping. Add a JSDoc to each query.
- [ ] **Step 5: Run** `pnpm check && pnpm test:db`. Expected: all pass.
- [ ] **Step 6: Commit** `feat(catalog): add visible-only title, chapter and search queries with cursor pagination`.

### Task 6: CI for database tests and phase wrap-up

**Files:**
- Modify: `.github/workflows/ci.yml`, `PLAN.md`

**Interfaces:**
- New CI job `db` beside `check`: service `postgres:19-alpine` (or 18 if the fallback was used) with health check, env `TEST_DATABASE_URL=postgresql://ci:ci@localhost:5432/comic_video_test`, `DATABASE_URL` the same, `SESSION_SECRET` a 32+ character non-secret CI value, `APP_ORIGIN=http://localhost:3000`; steps: checkout, pnpm, node, `pnpm install --frozen-lockfile`, `pnpm test:db`. These CI values are not secrets.

- [ ] **Step 1: Write the job.** Run `pnpm install --frozen-lockfile && pnpm check && pnpm test:db` locally. Expected: exit 0.
- [ ] **Step 2: Tick Phase 2 in `PLAN.md`** only for tasks whose checks passed; the "Endpoints" line is reworded to "Queries" (no separate API, spec section 4 approach B).
- [ ] **Step 3: Commit** `ci: run database tests against PostgreSQL`.

### Phase report (then stop)

Show real output of `pnpm check`, `pnpm test:db` and the two "Done when" checks: a search for `dac sac` finding "Truyện Đặc Sắc Hữu Nghị", and the draft fixtures absent from every query. List rulings and anything unverified (CI runs only after push). Wait for the owner's approval before Phase 3.
