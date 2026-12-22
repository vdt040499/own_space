# Standalone Videos Implementation Plan

> Executed inline with superpowers:executing-plans. Design:
> `docs/superpowers/specs/2026-12-22-standalone-videos-design.md`.

**Goal:** each video is one title with one file, one category and many tags.

**Constraints:** project CLAUDE.md. No new dependency. Every task ends with
`pnpm check` and `pnpm test:db` green; tests are written first.

## Task 1: Categories

- Create: `prisma/migrations/*_categories`, `src/server/admin/categories.ts` (+ db test),
  `src/app/admin/categories/{page.tsx,actions.ts}`
- Modify: `prisma/schema.prisma`, `src/lib/admin-schemas.ts` (`categorySlug`),
  `src/server/admin/titles.ts`, `genre-manager.tsx` to `taxonomy-manager.tsx`
  (labels as props), `title-form.tsx` (category select for a video),
  admin layout, title pages, routes, messages, `test/clean-database.ts`
- Produces: `listCategories/createCategory/renameCategory/deleteCategory(db)`.
  Delete of a category in use returns `{ ok: false, error: "conflict" }`.
- A comic with a category is refused: `fieldErrors.categorySlug`.

## Task 2: `Episode` becomes `Video`

One commit, because the schema change breaks every user of `Episode` at once.

- Migration: guard (more than one episode per title raises), `Video` table,
  backfill, published videos without a category go to `DRAFT`, CHECKs
  `Video_never_published` and `Title_published_video_has_category`, drop `Episode`.
- Services: `src/server/admin/videos.ts` (`prepareVideoUpload(titleId)`,
  `listAttentionVideos`), `titles.ts` (create also creates the `Video`; type is
  fixed; publish needs category and `READY` under a row lock; delete removes the
  provider video), `src/server/jobs/video-sync.ts` (`syncVideo(titleId)`,
  `syncVideoByProviderId`, `recheckVideos`, `startVideoRecheck`).
- Admin UI: video section on the title page; remove the episode pages and the
  shared numbered form (chapters return to their own components).
- Public: the title page plays a video; remove the episode route, episode list
  and prev/next; cards show the duration; "Tiếp tục" links to the title.
- Seed: categories, one `READY` video per published video title, no episodes.

## Task 3: Filters and similar videos

- `listTitles({ category })`, `listCategories()`, `listGenres({ type, category })`.
- `rankSimilar(current, candidates, limit)` in `src/lib/similar.ts`: shared tags,
  then same category, then newest; drop candidates sharing neither.
- `similarVideos(slug)` in catalog queries (visibility rule, then rank).
- `/videos?category=&tag=` chips; "Video cùng thể loại" on the video page.

## Task 4: End-to-end and docs

- Rewrite `e2e/admin-video.spec.ts` and `e2e/watch.spec.ts`; adapt `title.spec.ts`.
- Update the data model in the site design and Phase 5 of `PLAN.md`.
- Full gate: `pnpm check && pnpm test:db && pnpm e2e`.
