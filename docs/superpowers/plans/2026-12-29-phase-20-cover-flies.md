# Phase 20: The Cover Flies to Its Page Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The cover of a tapped card moves to its place on the new page right after the tap, and the skeleton already shows the name, the cover and the colours.

**Architecture:** A card's link remembers the tapped title in the memory of the tab. The skeleton, which Next loads ahead, reads it and draws that title in the shape of its type. The picture of the card, of the skeleton and of the page share one name, so the browser moves one to the next with a view transition.

**Tech Stack:** Next.js 16.5 (App Router, Partial Prefetching), React 19.3 `<ViewTransition>`, Tailwind CSS 4.3, Vitest, Playwright 1.66. No new dependency.

**Spec:** `docs/superpowers/specs/2026-12-29-cover-flies-design.md`

## Global Constraints

- A flight takes 300 ms, not more. React shows the page only when it is over.
- No request that is not made today, no cached pages, nothing stored on the device.
- The skeleton shows a remembered title only when it is the one in the address.
- A name belongs to one card, not to a title.
- Albums and the banner button do not fly. Their skeleton knows the title all the same.
- Reduced motion: no flight, same content. Back: no animation.
- The page of a title is loaded and checked as today: login, and only published titles.
- No new dependency, no migration, no new environment variable, no change of the security policy.
- No `any`. Code, comments and commits are in English. Text for users stays in `src/messages/en.ts`; this phase needs none.
- The repository is public: no domain, address, email or key in code, tests or commits.
- Nothing is pushed. A push to `main` updates the live site and needs the owner's OK.

## How this plan was checked

All code below was tried on 2026-12-29 in a throwaway copy. Then this file was followed step by step in a clean checkout, with the code taken from the file itself. Every "make sure it fails" step of tasks 1 to 4 fails as written, every "run again" step passes, and the result was the same code.

- Lint, types, formatting and 762 unit tests pass, and the production build works.
- The whole browser suite in one go: 413 passed, 4 skipped, none failed, one "flaky". That one (`deletion.spec.ts`) waited more than 5 seconds for an admin page while packages were being installed on the same computer. Alone, with nothing compiled yet, it passes at all three widths. The test of the cover behind the player was written after this run and passed by itself.
- The new tests and `motion.spec.ts` also pass in Playwright's WebKit 27.2 as an iPhone 14 (23 tests).
- `scripts/check-flight.ts` on a production build, in Chromium at 360 px:

| | Flight starts | Page, new | Page, `main` today |
|---|---|---|---|
| Fast answer | 35 ms | 366 to 372 ms | 348 ms |
| Answer 600 ms late | 34 ms | 635 to 639 ms | 620 to 631 ms |
| The same, cover not in the cache | 37 ms | 1255 to 1258 ms | 1234 to 1236 ms |

- Home and Browse grow by about 1 KB after compression, because each card hands its title to the browser once more.
- Not tried: a real phone, real covers from the CDN, and Bunny's real player over the cover.

## Things that are easy to get wrong

- **Never call a class `shimmer`.** `shadcn/tailwind.css` has a utility of that name with `background-clip: text`. Since phase 18 it has hidden the grey of every loading box, on the live site too. Task 1 repairs this.
- **Keep the class of a loading box short.** React sends a skeleton together with the start of the page only while both are small (12,800 bytes). With the longer name `skeleton-shimmer`, Browse showed the skeleton of the home page first, and `motion.spec.ts` failed.
- **An eager picture without `onLoad` holds back everything around it.** If it is not in the cache, React shows the next skeleton further out for 300 ms, and that is the one of the home page. So the cover of the skeleton has an `onLoad` that does nothing.
- **`next dev` does not load skeletons ahead.** The browser tests show that covers fly, but only `scripts/check-flight.ts` shows how soon.
- **The top bar is clear only on a page that can scroll.** A short skeleton makes it solid, so the skeleton is at least as tall as the screen.
- **On a wide screen the name of a comic stands on top of its text**, so its place depends on how long the text is. The boxes stand for two lines of description and a rights note. With a longer text the name moves up a little when the page arrives. The cover does not move.
- **The banner has a heading with the name of the title.** A test that waits for the new page must look for `article h1`.
- **A browser test run makes new passwords.** Run `e2e/prepare-database.ts` again before `scripts/check-flight.ts` or the sample site, or the login fails.
- **A Mac on battery falls asleep during long tests.** Put `caffeinate -i` in front.

## Files

| File | Change |
|---|---|
| `src/app/globals.css`, `src/components/ui/skeleton.tsx` | Loading boxes that can be seen; the flight |
| `src/components/title-layout.ts` (new) | Boxes shared by a title page and its skeleton |
| `src/lib/flight-title.ts` (new) | What a card tells the next page |
| `src/components/cover-flight.tsx` (new) | The memory of the last tap, the link of a card, start and end of a flight |
| `src/components/title-skeleton.tsx` (new) | The skeleton of a comic, a video or an album, with what is known |
| `src/app/(site)/titles/[slug]/{loading,page}.tsx`, `src/components/{album,video}-details.tsx` | Use them |
| `src/components/{video-player,admin/video-section}.tsx` | The player fills a box that others may share |
| `src/components/{frame-card,poster-card,frame-art,featured-slide,title-cover}.tsx` | Links that remember, pictures that fly |
| `e2e/support/flights.ts` (new), `e2e/cover-flight.spec.ts` (new), `e2e/{motion,watch}.spec.ts` | Tests |
| `scripts/check-flight.ts` (new) | Times the flight on a production build |

The diffs below are real patches that leave out changes of indentation. Save one to a file and apply it with `git apply --ignore-whitespace <file>`, then run `pnpm exec prettier --write` on the files it names.

## Before Task 1

The project folder lies in iCloud, which makes copies of files while a server runs. Work in a worktree outside it, with two databases of its own: one for the database tests and the sample site, one for the browser tests.

```bash
git worktree add ~/code/own_space-phase-20 -b phase-20-build phase-20-cover-flies
docker exec own_space-db-1 createdb -U app comic_video_phase20_test
docker exec own_space-db-1 createdb -U app comic_video_phase20_e2e_test
cd ~/code/own_space-phase-20 && cp .env.example .env && pnpm install --frozen-lockfile
```

In `.env`: `DATABASE_URL` and `TEST_DATABASE_URL` both name `comic_video_phase20_test`, `STORAGE_DRIVER=local`, `VIDEO_DRIVER=local`, `APP_ORIGIN=http://localhost:3300`, `NEXT_PUBLIC_CDN_URL=http://localhost:3300/dev-storage/public` and a random `SESSION_SECRET` (`openssl rand -base64 48`). Never point them at the owner's database.

Browser tests get the second database. An empty database stops the server, so fill it once:

```bash
export E2E_DB="$(sed -n 's/^TEST_DATABASE_URL=//p' .env | tr -d '"' | sed 's/phase20_test/phase20_e2e_test/')"
TEST_DATABASE_URL="$E2E_DB" pnpm exec tsx e2e/prepare-database.ts
```

---

### Task 1: Loading boxes that can be seen

**Files:**
- Modify: `src/app/globals.css`, `src/components/ui/skeleton.tsx`
- Test: `e2e/motion.spec.ts`

**Interfaces:**
- Produces: the class `shine`, used only by `<Skeleton>`. Nothing else changes for callers.

- [x] **Step 1: Write the failing test**

```diff
diff --git a/e2e/motion.spec.ts b/e2e/motion.spec.ts
--- a/e2e/motion.spec.ts
+++ b/e2e/motion.spec.ts
@@ -123,6 +123,21 @@ test("nothing jumps when a page replaces its skeleton", async ({
   await context.close();
 });
 
+test("loading boxes can be seen", async ({ browser }) => {
+  // Without JavaScript the skeleton is never replaced.
+  const context = await browser.newContext({
+    javaScriptEnabled: false,
+    storageState: READER_STATE,
+  });
+  const page = await context.newPage();
+  await page.goto(COMIC);
+  const box = page.locator('[role="status"] [data-slot="skeleton"]').first();
+  await expect(box).toBeVisible();
+  // A class of the same name in a library once cut the colour to the text.
+  await expect(box).toHaveCSS("background-clip", "border-box");
+  await context.close();
+});
+
 test("the active filter is scrolled into view", async ({ page }) => {
   await open(page, "/browse?genre=tutorial");
   const chip = page.getByRole("link", { name: "Tutorial", exact: true });
```

- [x] **Step 2: Run it to make sure it fails**

```bash
TEST_DATABASE_URL="$E2E_DB" pnpm exec playwright test motion --project=w360 --retries=0 -g "loading boxes"
```

Expected: FAIL, `background-clip` is `text`.

- [x] **Step 3: Give the class a name of its own**

```diff
diff --git a/src/app/globals.css b/src/app/globals.css
--- a/src/app/globals.css
+++ b/src/app/globals.css
@@ -106,12 +106,15 @@
 }
 
 @layer components {
-  /* Loading boxes: light that passes over, instead of blinking. */
-  .shimmer {
+  /*
+   * Loading boxes: light that passes over, instead of blinking. Not called
+   * "shimmer": shadcn has a class of that name that hides the box.
+   */
+  .shine {
     position: relative;
     overflow: hidden;
   }
-  .shimmer::after {
+  .shine::after {
     content: "";
     position: absolute;
     inset: 0;
@@ -122,7 +125,7 @@
       transparent 80%
     );
     transform: translateX(-100%);
-    animation: shimmer 1.5s ease-in-out infinite;
+    animation: shine 1.5s ease-in-out infinite;
   }
 
   /* The bar at the top: solid by default, clear over a banner (see below). */
@@ -164,7 +167,7 @@
   }
 }
 
-@keyframes shimmer {
+@keyframes shine {
   to {
     transform: translateX(100%);
   }
@@ -266,7 +269,7 @@
 }
 
 @media (prefers-reduced-motion: reduce) {
-  .shimmer::after {
+  .shine::after {
     animation: none;
   }
   ::view-transition-old(*),
diff --git a/src/components/ui/skeleton.tsx b/src/components/ui/skeleton.tsx
--- a/src/components/ui/skeleton.tsx
+++ b/src/components/ui/skeleton.tsx
@@ -4,7 +4,7 @@ function Skeleton({ className, ...props }: React.ComponentProps<"div">) {
   return (
     <div
       data-slot="skeleton"
-      className={cn("shimmer rounded-md bg-muted", className)}
+      className={cn("shine rounded-md bg-muted", className)}
       {...props}
     />
   );
```

- [x] **Step 4: Run the whole file again**

```bash
TEST_DATABASE_URL="$E2E_DB" pnpm exec playwright test motion --project=w360 --retries=0
```

Expected: PASS, also "nothing jumps when a page replaces its skeleton".

- [x] **Step 5: Commit**

```bash
git add src e2e
git commit -m "fix(ui): loading boxes were hidden by a class of the same name"
```

---

### Task 2: Shared boxes, and the cover behind the player

**Files:**
- Create: `src/components/title-layout.ts`
- Modify: `src/app/(site)/titles/[slug]/page.tsx`, `src/components/album-details.tsx`, `src/components/video-details.tsx`, `src/components/video-player.tsx`, `src/components/admin/video-section.tsx`
- Test: `e2e/watch.spec.ts`

**Interfaces:**
- Produces: `COMIC_GRID_CLASS`, `COMIC_COVER_CLASS`, `COMIC_TEXT_CLASS`, `COMIC_NAME_CLASS`, `VIDEO_LIGHT_CLASS`, `VIDEO_GRID_CLASS`, `VIDEO_PLAYER_CLASS`, `VIDEO_NAME_CLASS`, `ALBUM_HEADER_CLASS`, `ALBUM_NAME_CLASS`, all strings.
- Changes: `<VideoPlayer>` fills the box around it. Whoever uses it gives it a box with `VIDEO_PLAYER_CLASS`.

One thing looks different: the cover of a comic now stands at the top of its row, not at the bottom. This shows only when the text beside it is taller than the cover.

- [x] **Step 1: Write the failing test**

```diff
diff --git a/e2e/watch.spec.ts b/e2e/watch.spec.ts
--- a/e2e/watch.spec.ts
+++ b/e2e/watch.spec.ts
@@ -82,3 +82,16 @@ test("a similar video opens with only one player alive", async ({ page }) => {
   // Next keeps the old page hidden in the DOM; its player must not stay alive.
   await expect(page.locator("iframe")).toHaveCount(1);
 });
+
+test("the cover stands behind the player until it shows something", async ({
+  page,
+}) => {
+  // A player that never answers.
+  await page.route("**/dev-video/player/**", () => {});
+  await page.goto(TITLE, { waitUntil: "commit" });
+  const player = page.locator("article iframe");
+  await expect(player).toBeVisible();
+  const cover = page.locator("article .aspect-video").first();
+  await expect(cover.locator("img, svg").first()).toBeVisible();
+  expect(await player.boundingBox()).toEqual(await cover.boundingBox());
+});
```

- [x] **Step 2: Run it to make sure it fails**

```bash
TEST_DATABASE_URL="$E2E_DB" pnpm exec playwright test watch --project=w360 --retries=0 -g "stands behind"
```

Expected: FAIL, there is no picture in the box of the player.

- [x] **Step 3: Write the shared boxes**

`src/components/title-layout.ts`:

```ts
/**
 * Boxes that a title page and its skeleton share, so that nothing moves when
 * one replaces the other.
 */
export const COMIC_GRID_CLASS =
  "mx-auto grid max-w-6xl grid-cols-[auto_1fr] gap-x-5 gap-y-6 px-4 pt-6 pb-8 sm:grid-rows-[1fr_auto] sm:gap-x-8 md:gap-x-12 md:px-8 md:pt-12 md:pb-12";
/** At the top, so that a long text beside the cover does not push it down. */
export const COMIC_COVER_CLASS =
  "relative w-44 shrink-0 self-start overflow-hidden rounded-xl shadow-2xl ring-1 shadow-black/70 ring-white/15 sm:row-span-2 sm:w-52 md:w-72";
export const COMIC_TEXT_CLASS = "col-span-2 min-w-0 max-w-2xl sm:col-span-1";
export const COMIC_NAME_CLASS =
  "font-heading text-4xl leading-[1.05] font-bold text-balance break-words md:text-6xl";

/** The light behind a player. It ends below it. */
export const VIDEO_LIGHT_CLASS =
  "absolute inset-x-0 top-0 -z-10 h-[26rem] md:h-[36rem]";
export const VIDEO_GRID_CLASS =
  "mx-auto grid max-w-6xl gap-10 px-4 pt-6 md:px-8 lg:grid-cols-[minmax(0,1fr)_17rem] lg:gap-8";
export const VIDEO_PLAYER_CLASS =
  "relative aspect-video w-full overflow-hidden rounded-md bg-black";
export const VIDEO_NAME_CLASS =
  "font-heading text-2xl font-bold break-words md:text-3xl";

export const ALBUM_HEADER_CLASS =
  "mx-auto max-w-6xl px-4 pt-10 pb-8 md:px-8 md:pt-16 md:pb-10";
export const ALBUM_NAME_CLASS =
  "max-w-3xl font-heading text-4xl leading-[1.05] font-bold text-balance break-words md:text-5xl";
```

- [x] **Step 4: Use them on the pages**

```diff
diff --git a/src/app/(site)/titles/[slug]/page.tsx b/src/app/(site)/titles/[slug]/page.tsx
--- a/src/app/(site)/titles/[slug]/page.tsx
+++ b/src/app/(site)/titles/[slug]/page.tsx
@@ -7,10 +7,17 @@ import { PageIn } from "@/components/page-motion";
 import { ResumeButton } from "@/components/resume-button";
 import { TitleBackdrop } from "@/components/title-backdrop";
 import { TitleCover } from "@/components/title-cover";
+import {
+  COMIC_COVER_CLASS,
+  COMIC_GRID_CLASS,
+  COMIC_NAME_CLASS,
+  COMIC_TEXT_CLASS,
+} from "@/components/title-layout";
 import { VideoDetails } from "@/components/video-details";
 import { Badge } from "@/components/ui/badge";
 import { progressAccount } from "@/lib/reading-progress";
 import { routes } from "@/lib/routes";
+import { cn } from "@/lib/utils";
 import { messages } from "@/messages/en";
 import { requireUser } from "@/server/auth/require";
 import { getTitleBySlug, similarVideos } from "@/server/catalog/queries";
@@ -53,8 +60,8 @@ export default async function TitlePage({
         <header className="relative isolate">
           <TitleBackdrop title={title} />
           {/* On a phone the facts stand beside the cover and the name below it. */}
-          <div className="mx-auto grid max-w-6xl grid-cols-[auto_1fr] gap-x-5 gap-y-6 px-4 pt-6 pb-8 sm:grid-rows-[1fr_auto] sm:gap-x-8 md:gap-x-12 md:px-8 md:pt-12 md:pb-12">
-            <div className="cover-land relative w-44 shrink-0 self-end overflow-hidden rounded-xl shadow-2xl ring-1 shadow-black/70 ring-white/15 sm:row-span-2 sm:w-52 md:w-72">
+          <div className={COMIC_GRID_CLASS}>
+            <div className={cn("cover-land", COMIC_COVER_CLASS)}>
               <div className="aspect-[2/3]">
                 <TitleCover title={title} ratio="2:3" priority />
               </div>
@@ -87,10 +94,8 @@ export default async function TitlePage({
               </div>
             </div>
 
-            <div className="col-span-2 min-w-0 max-w-2xl sm:col-span-1">
-              <h1 className="font-heading text-4xl leading-[1.05] font-bold text-balance break-words md:text-6xl">
-                {title.name}
-              </h1>
+            <div className={COMIC_TEXT_CLASS}>
+              <h1 className={COMIC_NAME_CLASS}>{title.name}</h1>
               <p className="mt-4 max-w-prose text-base leading-relaxed text-foreground/85">
                 {title.description}
               </p>
diff --git a/src/components/admin/video-section.tsx b/src/components/admin/video-section.tsx
--- a/src/components/admin/video-section.tsx
+++ b/src/components/admin/video-section.tsx
@@ -1,4 +1,5 @@
 import { VideoDownload } from "@/components/video-download";
+import { VIDEO_PLAYER_CLASS } from "@/components/title-layout";
 import { VideoPlayer } from "@/components/video-player";
 import { parseVideoError } from "@/lib/video-error";
 import { messages } from "@/messages/en";
@@ -44,10 +45,12 @@ export function VideoSection({
 
       {ready && bunnyVideoId ? (
         <Panel id="preview" heading={messages.admin.video.previewHeading}>
+          <div className={VIDEO_PLAYER_CLASS}>
             <VideoPlayer
               src={getVideoService().embedUrl(bunnyVideoId)}
               title={titleName}
             />
+          </div>
           <VideoDownload slug={slug} videoId={bunnyVideoId} />
         </Panel>
       ) : null}
diff --git a/src/components/album-details.tsx b/src/components/album-details.tsx
--- a/src/components/album-details.tsx
+++ b/src/components/album-details.tsx
@@ -5,6 +5,10 @@ import { PageIn } from "@/components/page-motion";
 import { PhotoGallery } from "@/components/photo-gallery";
 import { SaveViewed } from "@/components/save-viewed";
 import { TitleBackdrop } from "@/components/title-backdrop";
+import {
+  ALBUM_HEADER_CLASS,
+  ALBUM_NAME_CLASS,
+} from "@/components/title-layout";
 import { Badge } from "@/components/ui/badge";
 import type { TitleDetail } from "@/lib/catalog-schemas";
 import { countLabel } from "@/lib/count-label";
@@ -28,10 +32,8 @@ export function AlbumDetails({
       <article>
         <header className="relative isolate">
           <TitleBackdrop title={title} />
-          <div className="mx-auto max-w-6xl px-4 pt-10 pb-8 md:px-8 md:pt-16 md:pb-10">
-            <h1 className="max-w-3xl font-heading text-4xl leading-[1.05] font-bold text-balance break-words md:text-5xl">
-              {title.name}
-            </h1>
+          <div className={ALBUM_HEADER_CLASS}>
+            <h1 className={ALBUM_NAME_CLASS}>{title.name}</h1>
             <div className="mt-4 flex flex-wrap items-center gap-2 text-sm">
               <FreshBadge fresh={title.fresh} />
               <span className="text-foreground/80">
diff --git a/src/components/video-details.tsx b/src/components/video-details.tsx
--- a/src/components/video-details.tsx
+++ b/src/components/video-details.tsx
@@ -4,6 +4,13 @@ import { FreshBadge } from "@/components/fresh-badge";
 import { PageIn } from "@/components/page-motion";
 import { SaveViewed } from "@/components/save-viewed";
 import { TitleBackdrop } from "@/components/title-backdrop";
+import { TitleCover } from "@/components/title-cover";
+import {
+  VIDEO_GRID_CLASS,
+  VIDEO_LIGHT_CLASS,
+  VIDEO_NAME_CLASS,
+  VIDEO_PLAYER_CLASS,
+} from "@/components/title-layout";
 import { Badge } from "@/components/ui/badge";
 import { VideoDownload } from "@/components/video-download";
 import { VideoPlayer } from "@/components/video-player";
@@ -33,19 +40,22 @@ export function VideoDetails({
   return (
     <PageIn>
       <div className="relative isolate">
-        {/* The cover's light behind the player. It ends below it. */}
-        <div className="absolute inset-x-0 top-0 -z-10 h-[26rem] md:h-[36rem]">
+        <div className={VIDEO_LIGHT_CLASS}>
           <TitleBackdrop title={title} />
         </div>
-        <article className="mx-auto grid max-w-6xl gap-10 px-4 pt-6 md:px-8 lg:grid-cols-[minmax(0,1fr)_17rem] lg:gap-8">
+        <article className={VIDEO_GRID_CLASS}>
           <div className="flex min-w-0 flex-col gap-4">
             {title.videoId ? (
               <>
                 {/* Signed only after the page has checked login and visibility. */}
+                <div className={VIDEO_PLAYER_CLASS}>
+                  {/* Stays behind the player until that shows something. */}
+                  <TitleCover title={title} ratio="16:9" decorative />
                   <VideoPlayer
                     src={getVideoService().embedUrl(title.videoId)}
                     title={title.name}
                   />
+                </div>
                 <SaveViewed
                   account={account}
                   type="VIDEO"
@@ -55,9 +65,7 @@ export function VideoDetails({
               </>
             ) : null}
 
-            <h1 className="font-heading text-2xl font-bold break-words md:text-3xl">
-              {title.name}
-            </h1>
+            <h1 className={VIDEO_NAME_CLASS}>{title.name}</h1>
 
             <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
               <FreshBadge fresh={title.fresh} />
diff --git a/src/components/video-player.tsx b/src/components/video-player.tsx
--- a/src/components/video-player.tsx
+++ b/src/components/video-player.tsx
@@ -3,7 +3,7 @@
 import { useLayoutEffect, useRef } from "react";
 
 /**
- * The provider's player. The URL is signed and expires, so never cache it.
+ * The provider's player, over the whole box around it. The URL is signed and expires, so never cache it.
  *
  * The frame is created by hand so it can be removed when the page is hidden:
  * Next keeps previous pages alive in the DOM, and a hidden video keeps playing.
@@ -24,10 +24,5 @@ export function VideoPlayer({ src, title }: { src: string; title: string }) {
     return () => frame.remove();
   }, [src, title]);
 
-  return (
-    <div
-      ref={box}
-      className="aspect-video w-full overflow-hidden rounded-md bg-black"
-    />
-  );
+  return <div ref={box} className="absolute inset-0" />;
 }
```

- [x] **Step 5: Run the tests of the three pages**

```bash
TEST_DATABASE_URL="$E2E_DB" pnpm exec playwright test watch title.spec albums.spec --project=w360 --project=w1280 --retries=0
```

Expected: PASS.

- [x] **Step 6: Commit**

```bash
git add src e2e
git commit -m "refactor(ui): boxes shared by title pages, and the cover behind the player"
```

---

### Task 3: The skeleton knows the tapped title

**Files:**
- Create: `src/lib/flight-title.ts`, `src/components/cover-flight.tsx`, `src/components/title-skeleton.tsx`, `e2e/support/flights.ts`
- Modify: `src/app/(site)/titles/[slug]/loading.tsx`, `src/components/title-cover.tsx`, `src/components/frame-card.tsx`, `src/components/poster-card.tsx`, `src/components/featured-slide.tsx`
- Test: `src/lib/flight-title.test.ts`, `e2e/cover-flight.spec.ts`

**Interfaces:**
- Consumes: the classes of task 2; `TitleBackdrop({ title: { light } })`; `CardTitle` from `src/lib/card-title.ts`.
- Produces:
  - `type FlightTitle = Pick<CardTitle, "slug" | "name" | "type" | "coverKey" | "light" | "photoCount">`, `toFlightTitle(title: FlightTitle): FlightTitle`
  - `FlightLink({ title: FlightTitle; href?: string; ...props of Link })`, `useFlight(slug: string): { title: FlightTitle } | null`
  - `TitleSkeleton()` without props
  - `TitleCover` takes `onLoad?: () => void`
  - for tests: `recordFlights(page)`, `seenSoFar(page)`, `forgetSeen(page)`

- [x] **Step 1: Write the failing tests**

`src/lib/flight-title.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import type { CardTitle } from "./card-title";
import { toFlightTitle } from "./flight-title";

const CARD: CardTitle = {
  slug: "harbor",
  name: "Harbor",
  type: "ALBUM",
  coverKey: "covers/a.webp",
  previewKeys: ["photos/b.webp"],
  light: ["rgb(1 2 3)", "rgb(4 5 6)", "rgb(7 8 9)"],
  genres: ["Slice of Life"],
  latestNumber: null,
  durationSec: null,
  photoCount: 24,
  fresh: null,
};

describe("toFlightTitle", () => {
  it("keeps only what the skeleton of the page shows", () => {
    expect(toFlightTitle(CARD)).toEqual({
      slug: "harbor",
      name: "Harbor",
      type: "ALBUM",
      coverKey: "covers/a.webp",
      light: CARD.light,
      photoCount: 24,
    });
  });
});
```

What a page shows for a moment is written down by the page itself. `e2e/support/flights.ts`:

```ts
import type { Page } from "@playwright/test";

type Size = { width: number; height: number };
/** One cover on its way, as the browser runs it. */
export type SeenFlight = { from: Size; to: Size; startMs: number };
/** What the skeleton of a title page showed. Places count from the page's top. */
export type SeenSkeleton = {
  text: string;
  cover: string | null;
  coverTop: number | null;
  nameTop: number | null;
};
type Seen = {
  flights: SeenFlight[];
  skeletons: SeenSkeleton[];
  /** When the page itself was there, counted from the tap. */
  pageMs: number | null;
};

/** Runs in the page, before its own scripts. */
function record() {
  const seen: Seen = { flights: [], skeletons: [], pageMs: null };
  let tappedAt = 0;
  Object.assign(window, { seen });
  window.addEventListener("click", () => (tappedAt = performance.now()), true);

  const start = document.startViewTransition?.bind(document);
  if (start) {
    document.startViewTransition = (update) => {
      const transition = start(update);
      transition.ready.then(
        () => {
          for (const { effect } of document.getAnimations()) {
            if (!(effect instanceof KeyframeEffect)) continue;
            if (!effect.pseudoElement?.includes("group(cover-")) continue;
            const frames = effect.getKeyframes();
            const size = (frame: ComputedKeyframe | undefined): Size => ({
              width: parseFloat(String(frame?.width)),
              height: parseFloat(String(frame?.height)),
            });
            seen.flights.push({
              from: size(frames[0]),
              to: size(frames.at(-1)),
              startMs: Math.round(performance.now() - tappedAt),
            });
          }
        },
        () => {},
      );
      return transition;
    };
  }

  new MutationObserver(() => {
    const headings = [...document.querySelectorAll("article h1")];
    if (headings.some((heading) => heading.checkVisibility())) {
      seen.pageMs ??= Math.round(performance.now() - tappedAt);
    }
    const top = document.querySelector("main")?.getBoundingClientRect().top;
    for (const status of document.querySelectorAll("main [role=status]")) {
      if (!status.checkVisibility() || top === undefined) continue;
      const cover = status.querySelector("img, svg");
      const name = status.querySelector("p");
      const place = (element: Element | null) =>
        element ? Math.round(element.getBoundingClientRect().top - top) : null;
      const now: SeenSkeleton = {
        text: status.textContent ?? "",
        cover: status.querySelector("img")?.src ?? null,
        coverTop: place(cover),
        nameTop: place(name),
      };
      const last = seen.skeletons.at(-1);
      if (JSON.stringify(last) !== JSON.stringify(now)) {
        seen.skeletons.push(now);
      }
    }
  }).observe(document, { childList: true, subtree: true, attributes: true });
}

/** Writes down every flight and every skeleton from now on. */
export const recordFlights = (page: Page) => page.addInitScript(record);

export const seenSoFar = (page: Page) =>
  page.evaluate(() => (window as unknown as { seen: Seen }).seen);

export const forgetSeen = (page: Page) =>
  page.evaluate(() => {
    const { seen } = window as unknown as { seen: Seen };
    seen.flights.length = 0;
    seen.skeletons.length = 0;
    seen.pageMs = null;
  });
```

`e2e/cover-flight.spec.ts`:

```ts
import { expect, test, type Page } from "@playwright/test";
import { forgetSeen, recordFlights, seenSoFar } from "./support/flights";

const COMIC = { slug: "wind-knight", name: "Wind Knight" };
const VIDEO = { slug: "behind-the-pages", name: "Behind the Pages" };
const ALBUM = { slug: "harbor-at-first-light", name: "Harbor at First Light" };
const OTHER = { slug: "lantern-street", name: "Lantern Street" };

const card = (page: Page, slug: string, inside = "main") =>
  page.locator(`${inside} [data-card][href="/titles/${slug}"]`).first();

const heading = (page: Page, name: string) =>
  page.getByRole("heading", { level: 1, name }).filter({ visible: true });

async function open(page: Page, path: string) {
  await page.goto(path);
  await expect(page.locator("[data-card]").first()).toBeVisible();
}

test.beforeEach(async ({ page }) => {
  await recordFlights(page);
});

for (const [title, from] of [
  [COMIC, "/browse"],
  [VIDEO, "/videos"],
  [ALBUM, "/albums"],
] as const) {
  test(`the skeleton is already "${title.name}", and nothing jumps`, async ({
    page,
  }) => {
    await open(page, from);
    await card(page, title.slug).click();
    await expect(heading(page, title.name)).toBeVisible();
    const skeleton = (await seenSoFar(page)).skeletons.at(-1);
    expect(skeleton?.text).toContain(title.name);
    const nameTop = await heading(page, title.name).evaluate(
      (h1) =>
        h1.getBoundingClientRect().top -
        h1.closest("main")!.getBoundingClientRect().top,
    );
    expect(Math.abs(nameTop - skeleton!.nameTop!)).toBeLessThan(2);
  });
}

test("a banner button shows the name at once", async ({ page }) => {
  await page.goto("/");
  const slide = page.locator(".hero-slide").first();
  const name = await slide.getByRole("heading").innerText();
  await slide.getByRole("link").click();
  // The banner has a heading of the same name.
  await expect(page.locator("article h1")).toHaveText(name);
  const { skeletons } = await seenSoFar(page);
  expect(skeletons.at(-1)?.text).toContain(name);
});

test("a link that is no card never shows the cover tapped before", async ({
  page,
}) => {
  await open(page, "/browse");
  await card(page, COMIC.slug).click();
  await expect(heading(page, COMIC.name)).toBeVisible();
  await forgetSeen(page);
  await page.evaluate((path) => {
    const { next } = window as unknown as {
      next: { router: { push(path: string): void } };
    };
    next.router.push(path);
  }, `/titles/${OTHER.slug}`);
  await expect(heading(page, OTHER.name)).toBeVisible();
  const { skeletons } = await seenSoFar(page);
  for (const { text } of skeletons) expect(text).not.toContain(COMIC.name);
});
```

- [x] **Step 2: Run them to make sure they fail**

```bash
pnpm exec vitest run --project unit src/lib/flight-title.test.ts
TEST_DATABASE_URL="$E2E_DB" pnpm exec playwright test cover-flight --project=w360 --retries=0
```

Expected: the unit test cannot find `./flight-title`. In the browser the three skeletons and the banner button fail, because the skeleton has no name in it. "A link that is no card" passes already and has to go on passing.

- [x] **Step 3: Remember the tap**

`src/lib/flight-title.ts`:

```ts
import type { CardTitle } from "./card-title";

/** What a tapped card tells the skeleton of its page. */
export type FlightTitle = Pick<
  CardTitle,
  "slug" | "name" | "type" | "coverKey" | "light" | "photoCount"
>;

/** Leaves out the rest of a card, because this is sent once more per card. */
export function toFlightTitle(title: FlightTitle): FlightTitle {
  const { slug, name, type, coverKey, light, photoCount } = title;
  return { slug, name, type, coverKey, light, photoCount };
}
```

`src/components/cover-flight.tsx`:

```tsx
"use client";

import Link from "next/link";
import { useSyncExternalStore, type ComponentProps } from "react";
import type { FlightTitle } from "@/lib/flight-title";
import { routes } from "@/lib/routes";

/** The card tapped last. */
type Flight = { title: FlightTitle };

/** In the memory of this tab only. The server never sets it. */
let lastFlight: Flight | null = null;

const getFlight = () => lastFlight;
const getServerFlight = () => null;
/** Nobody has to hear about a tap: the page it opens renders after it. */
const subscribe = () => () => {};

/** The last tapped card, if it was one of this title. */
export function useFlight(slug: string): Flight | null {
  const flight = useSyncExternalStore(subscribe, getFlight, getServerFlight);
  return flight?.title.slug === slug ? flight : null;
}

/**
 * A link to a title that hands its cover, name and light to the next page.
 */
export function FlightLink({
  title,
  href,
  ...props
}: { title: FlightTitle; href?: string } & Omit<
  ComponentProps<typeof Link>,
  "href" | "title" | "onNavigate"
>) {
  const page = routes.title(title.slug);
  return (
    <Link
      {...props}
      href={href ?? page}
      onNavigate={() => {
        // Not for a card that opens the reader.
        if (!href || href === page) lastFlight = { title };
      }}
    />
  );
}
```

- [x] **Step 4: Draw what is known**

`src/components/title-skeleton.tsx`:

```tsx
"use client";

import { useParams } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { useFlight } from "@/components/cover-flight";
import { TitleBackdrop } from "@/components/title-backdrop";
import { TitleCover } from "@/components/title-cover";
import {
  ALBUM_HEADER_CLASS,
  ALBUM_NAME_CLASS,
  COMIC_COVER_CLASS,
  COMIC_GRID_CLASS,
  COMIC_NAME_CLASS,
  COMIC_TEXT_CLASS,
  VIDEO_GRID_CLASS,
  VIDEO_LIGHT_CLASS,
  VIDEO_NAME_CLASS,
  VIDEO_PLAYER_CLASS,
} from "@/components/title-layout";
import { Skeleton } from "@/components/ui/skeleton";
import { countLabel } from "@/lib/count-label";
import type { FlightTitle } from "@/lib/flight-title";
import { messages } from "@/messages/en";

/**
 * React waits for an eager picture without `onLoad` before it shows anything
 * around it, and meanwhile the skeleton of the home page would stand here.
 */
const DO_NOT_WAIT = () => {};

const PHOTOS = 6;

function Cover({
  title,
  ratio,
}: {
  title: FlightTitle;
  ratio: "2:3" | "16:9";
}) {
  return (
    <TitleCover
      title={title}
      ratio={ratio}
      decorative
      priority
      onLoad={DO_NOT_WAIT}
    />
  );
}

function Status({ children }: { children: ReactNode }) {
  return (
    // As tall as the screen: the top bar is clear only on a page that scrolls.
    <div role="status" aria-label={messages.a11y.loading} className="min-h-svh">
      {children}
    </div>
  );
}

/** A comic, whose cover and name may be known already. */
function ComicSkeleton({ title }: { title?: FlightTitle }) {
  return (
    <div className="relative isolate">
      {title ? <TitleBackdrop title={title} /> : null}
      <div className={COMIC_GRID_CLASS}>
        {title ? (
          <div className={COMIC_COVER_CLASS}>
            <div className="aspect-[2/3]">
              <Cover title={title} ratio="2:3" />
            </div>
          </div>
        ) : (
          <Skeleton className="aspect-[2/3] w-44 rounded-xl sm:row-span-2 sm:w-52 md:w-72" />
        )}
        <div className="self-end">
          <Skeleton className="h-14 w-16" />
          <Skeleton className="mt-3 h-5 w-28" />
        </div>
        <div className={COMIC_TEXT_CLASS}>
          {title ? (
            <p className={COMIC_NAME_CLASS}>{title.name}</p>
          ) : (
            <Skeleton className="h-20 w-4/5" />
          )}
          <Skeleton className="mt-4 h-13 w-full max-w-prose" />
          <Skeleton className="mt-2 h-5 w-56" />
          <Skeleton className="mt-6 h-12 w-full rounded-full sm:w-56" />
        </div>
      </div>
    </div>
  );
}

function VideoSkeleton({ title }: { title: FlightTitle }) {
  return (
    <div className="relative isolate">
      <div className={VIDEO_LIGHT_CLASS}>
        <TitleBackdrop title={title} />
      </div>
      <div className={VIDEO_GRID_CLASS}>
        <div className="flex min-w-0 flex-col gap-4">
          <div className={VIDEO_PLAYER_CLASS}>
            <Cover title={title} ratio="16:9" />
          </div>
          <p className={VIDEO_NAME_CLASS}>{title.name}</p>
          <Skeleton className="h-5 w-48" />
          <Skeleton className="h-14 w-full max-w-prose" />
        </div>
      </div>
    </div>
  );
}

function AlbumSkeleton({ title }: { title: FlightTitle }) {
  return (
    <>
      <div className="relative isolate">
        <TitleBackdrop title={title} />
        <div className={ALBUM_HEADER_CLASS}>
          <p className={ALBUM_NAME_CLASS}>{title.name}</p>
          <p className="mt-4 text-sm text-foreground/80">
            {countLabel(title.photoCount ?? 0, messages.title.photoCount)}
          </p>
          <Skeleton className="mt-4 h-14 w-full max-w-prose" />
        </div>
      </div>
      <div className="mx-auto grid max-w-6xl grid-cols-2 gap-1 px-1 md:grid-cols-3 md:px-8">
        {Array.from({ length: PHOTOS }, (_, i) => (
          <Skeleton key={i} className="aspect-[4/3] rounded-none" />
        ))}
      </div>
    </>
  );
}

const SKELETONS = {
  COMIC: ComicSkeleton,
  VIDEO: VideoSkeleton,
  ALBUM: AlbumSkeleton,
} as const;

function KnownTitle() {
  // Only the title in the address: the last tap can be long ago.
  const { slug } = useParams<{ slug: string }>();
  const flight = useFlight(slug);
  if (!flight) return <ComicSkeleton />;
  const Known = SKELETONS[flight.title.type];
  return <Known title={flight.title} />;
}

/** The page of a title while it loads, with what the tapped card knew. */
export function TitleSkeleton() {
  return (
    <Status>
      {/* The address is not known yet when Next prepares the skeleton. */}
      <Suspense fallback={<ComicSkeleton />}>
        <KnownTitle />
      </Suspense>
    </Status>
  );
}
```

`src/app/(site)/titles/[slug]/loading.tsx`:

```tsx
import { SkeletonOut } from "@/components/page-motion";
import { TitleSkeleton } from "@/components/title-skeleton";

/** Same shape as the page, so nothing jumps when data arrives. */
export default function Loading() {
  return (
    <SkeletonOut>
      {/* An element of its own: the animation needs one to fade. */}
      <div>
        <TitleSkeleton />
      </div>
    </SkeletonOut>
  );
}
```

```diff
diff --git a/src/components/title-cover.tsx b/src/components/title-cover.tsx
--- a/src/components/title-cover.tsx
+++ b/src/components/title-cover.tsx
@@ -19,6 +19,8 @@ type TitleCoverProps = {
   decorative?: boolean;
   /** True for the picture that is on screen first. */
   priority?: boolean;
+  /** Also tells React not to hold back the page for this picture. */
+  onLoad?: () => void;
   className?: string;
 };
 
@@ -28,6 +30,7 @@ export function TitleCover({
   ratio,
   decorative = false,
   priority = false,
+  onLoad,
   className,
 }: TitleCoverProps) {
   if (!title.coverKey) {
@@ -54,6 +57,7 @@ export function TitleCover({
       loading={priority ? "eager" : "lazy"}
       fetchPriority={priority ? "high" : undefined}
       decoding="async"
+      onLoad={onLoad}
       className={cn("cover-light size-full object-cover", className)}
       style={lightStyle(title.light)}
     />
```

- [x] **Step 5: Let cards and the banner button use the new link**

```diff
diff --git a/src/components/featured-slide.tsx b/src/components/featured-slide.tsx
--- a/src/components/featured-slide.tsx
+++ b/src/components/featured-slide.tsx
@@ -1,11 +1,11 @@
-import Link from "next/link";
+import { FlightLink } from "@/components/cover-flight";
 import { FreshBadge } from "@/components/fresh-badge";
 import { TitleBackdrop } from "@/components/title-backdrop";
 import { TitleCover } from "@/components/title-cover";
 import { TYPE_ICONS } from "@/components/type-icons";
 import { buttonVariants } from "@/components/ui/button";
 import { cardMeta, type CardTitle } from "@/lib/card-title";
-import { routes } from "@/lib/routes";
+import { toFlightTitle } from "@/lib/flight-title";
 import { cn } from "@/lib/utils";
 import { messages } from "@/messages/en";
 
@@ -79,8 +79,9 @@ export function FeaturedSlide({ title, first }: FeaturedSlideProps) {
           <p className="mt-3 line-clamp-2 max-w-prose text-base leading-relaxed text-foreground/85 md:line-clamp-3">
             {title.description}
           </p>
-          <Link
-            href={routes.title(title.slug)}
+          {/* The picture does not fly: on a phone it fills the banner. */}
+          <FlightLink
+            title={toFlightTitle(title)}
             className={cn(
               buttonVariants({ size: "lg" }),
               "press mt-5 h-12 rounded-full px-7 text-base",
@@ -88,7 +89,7 @@ export function FeaturedSlide({ title, first }: FeaturedSlideProps) {
           >
             <TypeIcon className="size-4" aria-hidden="true" />
             {isVideo ? messages.home.watchNow : messages.home.readNow}
-          </Link>
+          </FlightLink>
         </div>
       </div>
     </div>
diff --git a/src/components/frame-card.tsx b/src/components/frame-card.tsx
--- a/src/components/frame-card.tsx
+++ b/src/components/frame-card.tsx
@@ -1,12 +1,12 @@
-import Link from "next/link";
 import { CARD_ART_CLASS, CARD_BOX_CLASS } from "@/components/card-styles";
+import { FlightLink } from "@/components/cover-flight";
 import { FrameArt } from "@/components/frame-art";
 import { FreshBadge } from "@/components/fresh-badge";
 import { TYPE_ICONS } from "@/components/type-icons";
 import { cardMeta, type CardTitle } from "@/lib/card-title";
 import { countLabel } from "@/lib/count-label";
+import { toFlightTitle } from "@/lib/flight-title";
 import { formatDuration } from "@/lib/format-duration";
-import { routes } from "@/lib/routes";
 import { cn } from "@/lib/utils";
 import { messages } from "@/messages/en";
 
@@ -49,8 +49,9 @@ export function FrameCard({
   const line = meta ?? (size ? null : cardMeta(title, messages.title.chapter));
 
   return (
-    <Link
-      href={href ?? routes.title(title.slug)}
+    <FlightLink
+      title={toFlightTitle(title)}
+      href={href}
       data-card
       className={cn(
         "group press block scroll-mx-4 rounded-md outline-offset-4",
@@ -97,6 +98,6 @@ export function FrameCard({
           </span>
         ) : null}
       </p>
-    </Link>
+    </FlightLink>
   );
 }
diff --git a/src/components/poster-card.tsx b/src/components/poster-card.tsx
--- a/src/components/poster-card.tsx
+++ b/src/components/poster-card.tsx
@@ -1,9 +1,9 @@
-import Link from "next/link";
 import { CARD_ART_CLASS, CARD_BOX_CLASS } from "@/components/card-styles";
+import { FlightLink } from "@/components/cover-flight";
 import { FreshBadge } from "@/components/fresh-badge";
 import { TitleCover } from "@/components/title-cover";
 import { cardMeta, type CardTitle } from "@/lib/card-title";
-import { routes } from "@/lib/routes";
+import { toFlightTitle } from "@/lib/flight-title";
 import { cn } from "@/lib/utils";
 import { messages } from "@/messages/en";
 
@@ -22,8 +22,8 @@ export function PosterCard({
   const genre = title.genres[0];
 
   return (
-    <Link
-      href={routes.title(title.slug)}
+    <FlightLink
+      title={toFlightTitle(title)}
       data-card
       className={cn(
         "group press block scroll-mx-4 rounded-md outline-offset-4",
@@ -84,6 +84,6 @@ export function PosterCard({
           </p>
         </div>
       </div>
-    </Link>
+    </FlightLink>
   );
 }
```

- [x] **Step 6: Run the tests again**, at all three widths. Expected: PASS.

```bash
pnpm exec vitest run --project unit src/lib/flight-title.test.ts
TEST_DATABASE_URL="$E2E_DB" pnpm exec playwright test cover-flight --project=w360 --project=w768 --project=w1280 --retries=0
```

- [x] **Step 7: Commit**

```bash
git add src e2e
git commit -m "feat(ui): the skeleton of a title shows what the tapped card knew"
```

---

### Task 4: The cover flies

**Files:**
- Modify: `src/components/cover-flight.tsx`, `src/components/title-skeleton.tsx`, `src/components/frame-art.tsx`, `src/components/poster-card.tsx`, `src/components/video-details.tsx`, `src/app/(site)/titles/[slug]/page.tsx`, `src/app/globals.css`
- Test: `e2e/cover-flight.spec.ts`

**Interfaces:**
- Consumes: `FlightLink`, `useFlight` and the memory of the last tap from task 3.
- Produces: `FlightStart({ children })` around the one element that is the picture of a card; `FlightEnd({ slug, landing?, className?, children })`, a box with a cover. The class `cover-fly` for `::view-transition-group`.

- [x] **Step 1: Write the failing tests**

```diff
diff --git a/e2e/cover-flight.spec.ts b/e2e/cover-flight.spec.ts
--- a/e2e/cover-flight.spec.ts
+++ b/e2e/cover-flight.spec.ts
@@ -17,10 +17,43 @@ async function open(page: Page, path: string) {
   await expect(page.locator("[data-card]").first()).toBeVisible();
 }
 
+/** Covers that really moved, and not only from the skeleton to the page. */
+const moved = async (page: Page) =>
+  (await seenSoFar(page)).flights.filter(
+    ({ from, to }) => Math.abs(from.width - to.width) > 1,
+  );
+
 test.beforeEach(async ({ page }) => {
   await recordFlights(page);
 });
 
+for (const [title, from] of [
+  [COMIC, "/browse"],
+  [VIDEO, "/videos"],
+] as const) {
+  test(`the cover of "${title.name}" flies from its card to its page`, async ({
+    page,
+  }) => {
+    const errors: string[] = [];
+    page.on("pageerror", (error) => errors.push(error.message));
+    page.on("console", (message) => {
+      if (message.type() === "error") errors.push(message.text());
+    });
+    await open(page, from);
+    await card(page, title.slug).click();
+    await expect(heading(page, title.name)).toBeVisible();
+    await expect.poll(() => moved(page)).toHaveLength(1);
+    const [flight] = await moved(page);
+    const shape = ({ width, height }: { width: number; height: number }) =>
+      width / height;
+    expect(flight!.to.width).toBeGreaterThan(flight!.from.width);
+    // Same shape, so the picture is not squeezed on the way.
+    expect(shape(flight!.from)).toBeCloseTo(shape(flight!.to), 1);
+    // React complains here when two pictures have the same name.
+    expect(errors).toEqual([]);
+  });
+}
+
 for (const [title, from] of [
   [COMIC, "/browse"],
   [VIDEO, "/videos"],
@@ -43,7 +76,35 @@ for (const [title, from] of [
   });
 }
 
-test("a banner button shows the name at once", async ({ page }) => {
+test("a similar video flies to the page that opens", async ({ page }) => {
+  await page.goto(`/titles/${VIDEO.slug}`);
+  await expect(heading(page, VIDEO.name)).toBeVisible();
+  const similar = page.locator("[aria-labelledby=similar-heading] [data-card]");
+  const name = await similar.first().locator("[data-card-name]").innerText();
+  await similar.first().scrollIntoViewIfNeeded();
+  await similar.first().click();
+  await expect(heading(page, name)).toBeVisible();
+  await expect.poll(() => moved(page)).toHaveLength(1);
+});
+
+test("a title in two rows flies from the card that was tapped", async ({
+  page,
+}) => {
+  await page.goto(`/titles/${VIDEO.slug}`);
+  await expect(heading(page, VIDEO.name)).toBeVisible();
+  for (const row of ["row-recent", "row-videos"]) {
+    await open(page, "/");
+    const tapped = card(page, VIDEO.slug, `[aria-labelledby="${row}"]`);
+    await tapped.scrollIntoViewIfNeeded();
+    await tapped.click();
+    await expect(heading(page, VIDEO.name)).toBeVisible();
+    await expect.poll(() => moved(page), row).toHaveLength(1);
+  }
+});
+
+test("a banner button shows the cover at once, without a flight", async ({
+  page,
+}) => {
   await page.goto("/");
   const slide = page.locator(".hero-slide").first();
   const name = await slide.getByRole("heading").innerText();
@@ -52,6 +113,7 @@ test("a banner button shows the name at once", async ({ page }) => {
   await expect(page.locator("article h1")).toHaveText(name);
   const { skeletons } = await seenSoFar(page);
   expect(skeletons.at(-1)?.text).toContain(name);
+  expect(await moved(page)).toEqual([]);
 });
 
 test("a link that is no card never shows the cover tapped before", async ({
@@ -70,4 +132,21 @@ test("a link that is no card never shows the cover tapped before", async ({
   await expect(heading(page, OTHER.name)).toBeVisible();
   const { skeletons } = await seenSoFar(page);
   for (const { text } of skeletons) expect(text).not.toContain(COMIC.name);
+  expect(await moved(page)).toEqual([]);
+});
+
+test("with reduced motion nothing flies, and Back finds the list as it was", async ({
+  page,
+}) => {
+  await page.emulateMedia({ reducedMotion: "reduce" });
+  await open(page, "/browse");
+  const tapped = card(page, COMIC.slug);
+  await tapped.scrollIntoViewIfNeeded();
+  const before = await page.evaluate(() => scrollY);
+  await tapped.click();
+  await expect(heading(page, COMIC.name)).toBeVisible();
+  expect((await seenSoFar(page)).flights).toEqual([]);
+  await page.goBack();
+  await expect(tapped).toBeInViewport();
+  expect(await page.evaluate(() => scrollY)).toBe(before);
 });
```

- [x] **Step 2: Run them to make sure they fail**

```bash
TEST_DATABASE_URL="$E2E_DB" pnpm exec playwright test cover-flight --project=w360 --retries=0
```

Expected: the four tests with a flight fail with an empty list. The others pass.

- [x] **Step 3: Name the start and the end**

```diff
diff --git a/src/components/cover-flight.tsx b/src/components/cover-flight.tsx
--- a/src/components/cover-flight.tsx
+++ b/src/components/cover-flight.tsx
@@ -1,12 +1,21 @@
 "use client";
 
 import Link from "next/link";
-import { useSyncExternalStore, type ComponentProps } from "react";
+import {
+  createContext,
+  useContext,
+  useId,
+  useSyncExternalStore,
+  ViewTransition,
+  type ComponentProps,
+  type ReactNode,
+} from "react";
 import type { FlightTitle } from "@/lib/flight-title";
 import { routes } from "@/lib/routes";
+import { cn } from "@/lib/utils";
 
-/** The card tapped last. */
-type Flight = { title: FlightTitle };
+/** The card tapped last, and the name its picture has on the page. */
+type Flight = { name: string; title: FlightTitle };
 
 /** In the memory of this tab only. The server never sets it. */
 let lastFlight: Flight | null = null;
@@ -16,6 +25,8 @@ const getServerFlight = () => null;
 /** Nobody has to hear about a tap: the page it opens renders after it. */
 const subscribe = () => () => {};
 
+const FlightName = createContext<string | undefined>(undefined);
+
 /** The last tapped card, if it was one of this title. */
 export function useFlight(slug: string): Flight | null {
   const flight = useSyncExternalStore(subscribe, getFlight, getServerFlight);
@@ -24,6 +35,8 @@ export function useFlight(slug: string): Flight | null {
 
 /**
  * A link to a title that hands its cover, name and light to the next page.
+ * Put the picture that should fly into a `FlightStart`; without one, they are
+ * only there at once.
  */
 export function FlightLink({
   title,
@@ -33,15 +46,55 @@ export function FlightLink({
   ComponentProps<typeof Link>,
   "href" | "title" | "onNavigate"
 >) {
+  // Of this card, not of the title: a title can stand in two rows of a page.
+  const name = `cover-${useId().replace(/[^\w-]/g, "")}`;
   const page = routes.title(title.slug);
   return (
+    <FlightName value={name}>
       <Link
         {...props}
         href={href ?? page}
         onNavigate={() => {
           // Not for a card that opens the reader.
-        if (!href || href === page) lastFlight = { title };
+          if (!href || href === page) lastFlight = { name, title };
         }}
       />
+    </FlightName>
+  );
+}
+
+/** The picture of a card. Takes one element. */
+export function FlightStart({ children }: { children: ReactNode }) {
+  return (
+    <ViewTransition
+      name={useContext(FlightName)}
+      share="cover-fly"
+      default="none"
+    >
+      {children}
+    </ViewTransition>
+  );
+}
+
+/** The place of the cover on the page of a title, and in its skeleton. */
+export function FlightEnd({
+  slug,
+  landing = false,
+  className,
+  children,
+}: {
+  slug: string;
+  /** Lets the cover tilt into place when it did not fly. */
+  landing?: boolean;
+  className?: string;
+  children: ReactNode;
+}) {
+  const flight = useFlight(slug);
+  return (
+    <ViewTransition name={flight?.name} share="cover-fly" default="none">
+      <div className={cn(className, landing && !flight && "cover-land")}>
+        {children}
+      </div>
+    </ViewTransition>
   );
 }
```

- [x] **Step 4: Put them around the pictures**

```diff
diff --git a/src/app/(site)/titles/[slug]/page.tsx b/src/app/(site)/titles/[slug]/page.tsx
--- a/src/app/(site)/titles/[slug]/page.tsx
+++ b/src/app/(site)/titles/[slug]/page.tsx
@@ -2,6 +2,7 @@ import { notFound } from "next/navigation";
 import { ZodError } from "zod";
 import { AlbumDetails } from "@/components/album-details";
 import { ChapterList } from "@/components/chapter-list";
+import { FlightEnd } from "@/components/cover-flight";
 import { FreshBadge } from "@/components/fresh-badge";
 import { PageIn } from "@/components/page-motion";
 import { ResumeButton } from "@/components/resume-button";
@@ -17,7 +18,6 @@ import { VideoDetails } from "@/components/video-details";
 import { Badge } from "@/components/ui/badge";
 import { progressAccount } from "@/lib/reading-progress";
 import { routes } from "@/lib/routes";
-import { cn } from "@/lib/utils";
 import { messages } from "@/messages/en";
 import { requireUser } from "@/server/auth/require";
 import { getTitleBySlug, similarVideos } from "@/server/catalog/queries";
@@ -61,11 +61,11 @@ export default async function TitlePage({
           <TitleBackdrop title={title} />
           {/* On a phone the facts stand beside the cover and the name below it. */}
           <div className={COMIC_GRID_CLASS}>
-            <div className={cn("cover-land", COMIC_COVER_CLASS)}>
+            <FlightEnd slug={title.slug} landing className={COMIC_COVER_CLASS}>
               <div className="aspect-[2/3]">
                 <TitleCover title={title} ratio="2:3" priority />
               </div>
-            </div>
+            </FlightEnd>
 
             <div className="flex min-w-0 flex-col items-start gap-3 self-end">
               <FreshBadge fresh={title.fresh} />
diff --git a/src/components/frame-art.tsx b/src/components/frame-art.tsx
--- a/src/components/frame-art.tsx
+++ b/src/components/frame-art.tsx
@@ -1,3 +1,4 @@
+import { FlightStart } from "@/components/cover-flight";
 import { lightStyle } from "@/components/light-style";
 import { TitleCover } from "@/components/title-cover";
 import type { CardTitle } from "@/lib/card-title";
@@ -29,7 +30,16 @@ export function FrameArt({
 }) {
   if (title.type === "VIDEO") {
     return (
-      <TitleCover title={title} ratio="16:9" decorative className={className} />
+      <FlightStart>
+        <div className="size-full">
+          <TitleCover
+            title={title}
+            ratio="16:9"
+            decorative
+            className={className}
+          />
+        </div>
+      </FlightStart>
     );
   }
   if (title.type === "ALBUM") {
@@ -66,6 +76,7 @@ export function FrameArt({
       className={cn("cover-light relative size-full", className)}
       style={lightStyle(title.light)}
     >
+      <FlightStart>
         <div
           className={cn(
             "absolute inset-y-[6%] aspect-[2/3] overflow-hidden rounded-sm shadow-lg ring-1 shadow-black/60 ring-white/15",
@@ -74,6 +85,7 @@ export function FrameArt({
         >
           <TitleCover title={title} ratio="2:3" decorative />
         </div>
+      </FlightStart>
     </div>
   );
 }
diff --git a/src/components/poster-card.tsx b/src/components/poster-card.tsx
--- a/src/components/poster-card.tsx
+++ b/src/components/poster-card.tsx
@@ -1,5 +1,5 @@
 import { CARD_ART_CLASS, CARD_BOX_CLASS } from "@/components/card-styles";
-import { FlightLink } from "@/components/cover-flight";
+import { FlightLink, FlightStart } from "@/components/cover-flight";
 import { FreshBadge } from "@/components/fresh-badge";
 import { TitleCover } from "@/components/title-cover";
 import { cardMeta, type CardTitle } from "@/lib/card-title";
@@ -31,12 +31,16 @@ export function PosterCard({
       )}
     >
       <div className={cn(CARD_BOX_CLASS, "aspect-[2/3]")}>
+        <FlightStart>
+          <div className="size-full">
             <TitleCover
               title={title}
               ratio="2:3"
               decorative
               className={CARD_ART_CLASS}
             />
+          </div>
+        </FlightStart>
         <FreshBadge
           fresh={title.fresh}
           className={cn(
diff --git a/src/components/title-skeleton.tsx b/src/components/title-skeleton.tsx
--- a/src/components/title-skeleton.tsx
+++ b/src/components/title-skeleton.tsx
@@ -2,7 +2,7 @@
 
 import { useParams } from "next/navigation";
 import { Suspense, type ReactNode } from "react";
-import { useFlight } from "@/components/cover-flight";
+import { FlightEnd, useFlight } from "@/components/cover-flight";
 import { TitleBackdrop } from "@/components/title-backdrop";
 import { TitleCover } from "@/components/title-cover";
 import {
@@ -64,11 +64,11 @@ function ComicSkeleton({ title }: { title?: FlightTitle }) {
       {title ? <TitleBackdrop title={title} /> : null}
       <div className={COMIC_GRID_CLASS}>
         {title ? (
-          <div className={COMIC_COVER_CLASS}>
+          <FlightEnd slug={title.slug} className={COMIC_COVER_CLASS}>
             <div className="aspect-[2/3]">
               <Cover title={title} ratio="2:3" />
             </div>
-          </div>
+          </FlightEnd>
         ) : (
           <Skeleton className="aspect-[2/3] w-44 rounded-xl sm:row-span-2 sm:w-52 md:w-72" />
         )}
@@ -99,9 +99,9 @@ function VideoSkeleton({ title }: { title: FlightTitle }) {
       </div>
       <div className={VIDEO_GRID_CLASS}>
         <div className="flex min-w-0 flex-col gap-4">
-          <div className={VIDEO_PLAYER_CLASS}>
+          <FlightEnd slug={title.slug} className={VIDEO_PLAYER_CLASS}>
             <Cover title={title} ratio="16:9" />
-          </div>
+          </FlightEnd>
           <p className={VIDEO_NAME_CLASS}>{title.name}</p>
           <Skeleton className="h-5 w-48" />
           <Skeleton className="h-14 w-full max-w-prose" />
diff --git a/src/components/video-details.tsx b/src/components/video-details.tsx
--- a/src/components/video-details.tsx
+++ b/src/components/video-details.tsx
@@ -1,4 +1,5 @@
 import Link from "next/link";
+import { FlightEnd } from "@/components/cover-flight";
 import { FrameCard } from "@/components/frame-card";
 import { FreshBadge } from "@/components/fresh-badge";
 import { PageIn } from "@/components/page-motion";
@@ -48,14 +49,14 @@ export function VideoDetails({
             {title.videoId ? (
               <>
                 {/* Signed only after the page has checked login and visibility. */}
-                <div className={VIDEO_PLAYER_CLASS}>
+                <FlightEnd slug={title.slug} className={VIDEO_PLAYER_CLASS}>
                   {/* Stays behind the player until that shows something. */}
                   <TitleCover title={title} ratio="16:9" decorative />
                   <VideoPlayer
                     src={getVideoService().embedUrl(title.videoId)}
                     title={title.name}
                   />
-                </div>
+                </FlightEnd>
                 <SaveViewed
                   account={account}
                   type="VIDEO"
```

- [x] **Step 5: Set the length of the flight**

```diff
diff --git a/src/app/globals.css b/src/app/globals.css
--- a/src/app/globals.css
+++ b/src/app/globals.css
@@ -367,6 +367,15 @@
 ::view-transition-new(.page-in) {
   animation: page-in 420ms var(--ease-soft) both;
 }
+/*
+ * The cover on its way from a card to its page. React shows the page only when
+ * this is over, so longer means later.
+ */
+::view-transition-group(.cover-fly) {
+  z-index: 50;
+  animation-duration: 300ms;
+  animation-timing-function: var(--ease-soft);
+}
 /* The bars stay where they are while the page between them changes. */
 ::view-transition-group(site-header),
 ::view-transition-group(mobile-nav) {
```

- [x] **Step 6: Run the tests again**, at all three widths and with `motion.spec.ts`. Expected: PASS.

```bash
TEST_DATABASE_URL="$E2E_DB" pnpm exec playwright test cover-flight motion --project=w360 --project=w768 --project=w1280 --retries=0
```

- [x] **Step 7: Commit**

```bash
git add src e2e
git commit -m "feat(ui): the cover of a tapped card flies to its page"
```

---

### Task 5: Time it on a production build, and try Safari

**Files:**
- Create: `scripts/check-flight.ts`

**Interfaces:**
- Consumes: `recordFlights`, `seenSoFar`, `forgetSeen` from task 3.

- [x] **Step 1: Write the script**

`scripts/check-flight.ts`:

```ts
/**
 * Times the flight of a cover on a production build, which loads skeletons ahead
 * as the live site does. `next dev`, where the browser tests run, does not.
 *
 * Builds and starts the site by itself, with made-up storage and video accounts
 * and the sample covers of `scripts/draw-covers.ts`. The browser can reach this
 * computer only. Needs the accounts of `e2e/prepare-database.ts`.
 *
 *   pnpm exec tsx scripts/check-flight.ts <folder for pictures>
 */
import "dotenv/config";
import { spawn, spawnSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { join, normalize } from "node:path";
import { chromium, type Page } from "@playwright/test";
import { readE2eAccounts } from "../e2e/support/accounts";
import { forgetSeen, recordFlights, seenSoFar } from "../e2e/support/flights";
import { messages } from "../src/messages/en";

const PORT = 3310;
const CDN_PORT = 3311;
const base = `http://localhost:${PORT}`;
const COVERS = ".dev-storage/public";
const MADE_UP = "made-up";
const ENV = {
  ...process.env,
  NODE_ENV: "production",
  NEXT_DIST_DIR: "",
  APP_ORIGIN: base,
  NEXT_PUBLIC_CDN_URL: `http://localhost:${CDN_PORT}`,
  CONTACT_EMAIL: "build@example.invalid",
  STORAGE_DRIVER: "b2",
  B2_ENDPOINT: "https://b2.example.invalid",
  B2_REGION: MADE_UP,
  B2_KEY_ID: MADE_UP,
  B2_APPLICATION_KEY: MADE_UP,
  B2_PRIVATE_BUCKET: MADE_UP,
  B2_PUBLIC_BUCKET: MADE_UP,
  VIDEO_DRIVER: "bunny",
  BUNNY_LIBRARY_ID: MADE_UP,
  BUNNY_API_KEY: MADE_UP,
  BUNNY_WEBHOOK_SECRET: MADE_UP,
  BUNNY_TOKEN_KEY: MADE_UP,
} as const;

/** A tap must show something within this time, even on a slow connection. */
const MAX_START_MS = 150;
const SLOW_ANSWER_MS = 600;
const SETTLE_MS = 700;
const RUNS = 3;

const TITLES = [
  { path: "/browse", slug: "wind-knight", key: "comic" },
  { path: "/videos", slug: "behind-the-pages", key: "video" },
] as const;

const WAYS = [
  { name: "fast answer", latency: 0, noCache: false },
  { name: "slow answer", latency: SLOW_ANSWER_MS, noCache: false },
  {
    name: "slow answer, cover not cached",
    latency: SLOW_ANSWER_MS,
    noCache: true,
  },
] as const;

/** Stands in for the image CDN. */
const cdn = createServer((request, response) => {
  const path = normalize(new URL(request.url!, base).pathname);
  readFile(join(COVERS, path)).then(
    (body) =>
      response
        .writeHead(200, {
          "Content-Type": "image/webp",
          "Cache-Control": "public, max-age=31536000, immutable",
        })
        .end(body),
    () => response.writeHead(404).end(),
  );
});

async function untilUp() {
  for (let i = 0; i < 60; i++) {
    const up = await fetch(`${base}/health`).then(
      ({ ok }) => ok,
      () => false,
    );
    if (up) return;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error("The site did not start");
}

async function signIn(page: Page) {
  const { email, password } = readE2eAccounts().reader;
  await page.goto(`${base}/login`, { waitUntil: "networkidle" });
  await page.getByLabel(messages.auth.email).fill(email);
  await page.getByLabel(messages.auth.password, { exact: true }).fill(password);
  await page.getByRole("button", { name: messages.auth.submit }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"));
}

const middle = (numbers: number[]) =>
  numbers.sort((a, b) => a - b)[Math.floor(numbers.length / 2)]!;

async function measure(out: string): Promise<boolean> {
  const browser = await chromium.launch({
    args: ["--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost"],
  });
  const context = await browser.newContext({
    viewport: { width: 360, height: 780 },
  });
  const page = await context.newPage();
  // tsx wraps named functions in a helper that the page does not have.
  await page.addInitScript("globalThis.__name = (value) => value");
  await recordFlights(page);
  await signIn(page);
  const session = await context.newCDPSession(page);
  await session.send("Network.enable");
  let good = true;

  for (const { name, latency, noCache } of WAYS) {
    for (const { path, slug, key } of TITLES) {
      const starts: number[] = [];
      const arrivals: number[] = [];
      for (let run = 0; run < RUNS; run++) {
        await page.goto(base + path, { waitUntil: "networkidle" });
        const card = page
          .locator(`[data-card][href="/titles/${slug}"]`)
          .first();
        await card.scrollIntoViewIfNeeded();
        await page.waitForTimeout(SETTLE_MS);
        await session.send("Network.setCacheDisabled", {
          cacheDisabled: noCache,
        });
        await session.send("Network.emulateNetworkConditions", {
          offline: false,
          latency,
          downloadThroughput: -1,
          uploadThroughput: -1,
        });
        await forgetSeen(page);
        await card.click({ noWaitAfter: true });
        if (latency && run === 0) {
          await page.waitForTimeout(SLOW_ANSWER_MS / 2);
          await page.screenshot({
            path: join(out, `${key}-${noCache ? "no-cache-" : ""}skeleton.png`),
          });
        }
        await page.locator("article h1:visible").waitFor();
        const { flights, skeletons, pageMs } = await seenSoFar(page);
        arrivals.push(pageMs!);
        const first = flights[0];
        const known = skeletons[0]?.cover !== null;
        if (!first || first.to.width <= first.from.width || !known)
          good = false;
        starts.push(first?.startMs ?? Infinity);
        await session.send("Network.setCacheDisabled", {
          cacheDisabled: false,
        });
        await session.send("Network.emulateNetworkConditions", {
          offline: false,
          latency: 0,
          downloadThroughput: -1,
          uploadThroughput: -1,
        });
      }
      const start = middle(starts);
      good &&= start <= MAX_START_MS;
      console.log(
        `${key}, ${name}: flies after ${start} ms, page after ${middle(arrivals)} ms`,
      );
    }
  }
  await browser.close();
  return good;
}

async function main() {
  const [out = "flight"] = process.argv.slice(2);
  mkdirSync(out, { recursive: true });
  const build = spawnSync("pnpm", ["exec", "next", "build"], {
    env: ENV,
    encoding: "utf8",
  });
  if (build.status !== 0) throw new Error(build.stdout + build.stderr);
  cdn.listen(CDN_PORT);
  const site = spawn(
    process.execPath,
    ["node_modules/next/dist/bin/next", "start", "-p", String(PORT)],
    { env: ENV, stdio: "ignore" },
  );
  try {
    await untilUp();
    const good = await measure(out);
    console.log(good ? "Flights: good" : "Flights: missing or late");
    if (!good) process.exitCode = 1;
  } finally {
    site.kill();
    cdn.close();
    cdn.closeAllConnections();
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
```

- [x] **Step 2: Run it** with fresh accounts and drawn covers. It builds the site itself and takes about a minute.

```bash
pnpm exec tsx e2e/prepare-database.ts && pnpm exec tsx scripts/draw-covers.ts
caffeinate -i pnpm exec tsx scripts/check-flight.ts <folder outside the repository>
```

Expected: `Flights: good`. Every flight starts within 150 ms, also with a late answer and a cover that is not in the cache. The page comes at most about 25 ms later than in the table above for `main`.

- [x] **Step 3: Look at the pictures** it took. Cover, name and light are there, and the boxes below them can be seen. In the picture without cache, colours stand in the place of the cover.

- [x] **Step 4: Run the tests in Safari's engine.** `pnpm exec playwright install webkit` loads it into Playwright's own cache, not into the project. Save this as `pw-webkit.config.ts` and do not commit it:

```text
import { devices } from "@playwright/test";
import base from "./playwright.config";
import { READER_STATE } from "./e2e/support/accounts";

export default {
  ...base,
  retries: 0,
  projects: [
    base.projects![0]!,
    {
      name: "iphone",
      dependencies: ["setup"],
      use: { ...devices["iPhone 14"], storageState: READER_STATE },
    },
  ],
} as typeof base;
```

```bash
TEST_DATABASE_URL="$E2E_DB" caffeinate -i pnpm exec playwright test -c pw-webkit.config.ts --project=iphone cover-flight motion
rm pw-webkit.config.ts
```

Expected: PASS.

- [x] **Step 5: Commit**

```bash
git add scripts
git commit -m "chore: time the flight of a cover on a production build"
```

---

### Task 6: The whole suite, the plan and the owner's phone

**Files:**
- Modify: `PLAN.md`, `docs/superpowers/plans/2026-12-29-phase-20-cover-flies.md`

- [x] **Step 1: Run everything.** Look at free memory and disk space first; the browser suite takes six to eight minutes.

```bash
pnpm check
(pnpm exec vitest run --project db --shard=1/2) & (TEST_DATABASE_URL="$E2E_DB" pnpm exec vitest run --project db --shard=2/2) & wait
TEST_DATABASE_URL="$E2E_DB" caffeinate -i pnpm exec playwright test --workers=3
```

Expected: no failure and no "flaky" test. The production build was already made by the script of task 5.

- [x] **Step 2: Add phase 20 to `PLAN.md`**, after phase 19. Tick a line only when its check has passed.

```markdown
### Phase 20: The cover flies to its page
Design: `docs/superpowers/specs/2026-12-29-cover-flies-design.md`.
Plan: `docs/superpowers/plans/2026-12-29-phase-20-cover-flies.md`.

- [ ] Loading boxes that can be seen again
- [ ] A skeleton in the shape of the tapped title, with its name, cover and light
- [ ] The cover flies from the card to the page
- [ ] Time on a production build, and Safari's engine
- [ ] Owner: try a comic, a video and an album on your own phone
- [ ] Owner: allow the push to `main`, which updates the live site
```

Under it, a "Notes" list with the real numbers of step 1 and of task 5.

- [x] **Step 3: Commit**

```bash
git add PLAN.md docs
git commit -m "docs: record phase 20"
```

- [ ] **Step 4: Stop and ask the owner to try it.** With their OK, open the sample site on the home network as in phase 19 and give them the address and the sample login. That is a development server: it does not load skeletons ahead, so covers start later there than on the live site. Tell them so. Switch it off afterwards.

- [ ] **Step 5: Release, only after the owner allows it.** Merge into `main` and push. GitHub runs the checks and updates the server. There is no migration.

- [ ] **Step 6: Check the live site.** The deploy job must end with `OK: <commit> deployed`. The owner taps a comic and a video with real covers, and looks whether Bunny's player takes the place of the cover without a flash.

**Going back:** revert the commits of tasks 2 to 5 in a new commit and push it, with the owner's OK. Task 1 can stay. To switch off only the flight, set `share="none"` in the two places of `src/components/cover-flight.tsx`.
