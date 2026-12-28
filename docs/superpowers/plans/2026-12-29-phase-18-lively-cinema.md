# Phase 18: Lively Cinema Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every page for readers gets depth, motion and a better layout on a phone, without a new dependency, a migration or a slower page.

**Architecture:** All motion is CSS in one part of `src/app/globals.css`. Components only carry its class names (`press`, `reveal`, `shelf`, ...). Two small React components mark a page and its skeleton for the browser's view transitions. New client code is limited to the filter row, which scrolls to the active chip, and the chapter list, which reads the saved place.

**Tech Stack:** Next.js 16.5 (App Router), React 19.3 (`ViewTransition`), Tailwind CSS 4.3, Vitest, Playwright 1.66. No new dependency.

**Spec:** `docs/superpowers/specs/2026-12-29-lively-cinema-design.md`, sections 4 to 8.

## Global Constraints

- Only `transform`, `translate`, `scale`, `rotate` and `opacity` move. Exception: a small detail such as a banner dot or the edge of a card under the mouse.
- Text has its full strength as soon as it is fully on screen. The first large picture of a page is never hidden at the start.
- An answer to a tap takes at most 160 ms, a change of page at most 450 ms.
- With "reduce motion" on, nothing moves by itself, on scroll or between pages.
- Scroll effects stand inside `@supports (animation-timeline: view())`. Without it the finished state shows.
- No new dependency, no change of the security policy, no migration, no new environment variable.
- On a phone, bars have a solid background, never `backdrop-filter`.
- Tailwind classes only, no inline styles. No `any`. UI text only in `src/messages/en.ts`.
- Admin pages change in one way only: their loading boxes get `shimmer`.
- An existing test may change only where the design changes what is on the page. Each such change is listed in the task that needs it.
- The repository is public: no domain, address, email or key in code, tests or commits.
- Nothing is pushed. A push to `main` updates the live site and needs the owner's OK.

## How this plan was checked

All code below was tried on 2026-12-29 in a throwaway copy, and this file was then followed task by task in a clean checkout. The result was the same code.

- Types, lint, formatting and 731 unit tests pass; the production build works.
- The whole browser suite ran once on a nearly final version: 342 passed. One test failed at all three widths, because it measured album photos while they were still rising; task 5 corrects it. "continues on another device" timed out once and passed on its second try, while another heavy script ran. Later it passed five times out of five, like on the old code.
- After the last changes, the affected files ran again at three widths (229 passed) and so did the admin tests (28 passed), without a retry.
- On the old code, the new tests fail and pass as each task says.
- Not run: the database tests, since no server code changes, and a real phone.

## What changed while it was carried out

Looking at the pages in task 7 showed two faults that the code below still has. Commit "fix(ui): skeletons that stand where the page does, and wide chapter numbers" corrects them:

- The skeletons of home, Albums and Search stood 8 to 16 px away from their page. A new test, "nothing jumps when a page replaces its skeleton", compares both.
- On a phone the large "2.5" reached under the text "Chapter 2.5". Numbers of three characters or more are smaller now.

## Things that are easy to get wrong

- **The `animation` shorthand resets `animation-timeline`.** Always write the timeline and the range after it.
- **Tailwind 4 moves things with the `translate` and `scale` properties**, not `transform`. `transition-transform` covers them, but `transition-[transform]` does not. A keyframe that sets `scale` replaces a `scale-*` class, one that sets `transform` adds to it.
- **`overflow: hidden` makes a box the scroller that `view()` listens to.** An element with `reveal` inside such a box never moves on. Put `reveal` outside it.
- **A sideways row inside a grid makes the page wider than the phone**, because a grid item is at least as wide as its content. Use `grid grid-cols-1`, whose column may shrink.
- **`ViewTransition` must be the outermost element** that a page or a `loading.tsx` returns. Below a `div` it does nothing.
- **A test that measures where things are must ask for reduced motion first**, or it measures a card halfway through `reveal`.
- **On a page too short to scroll, `scroll(root)` has no timeline**, so the top bar stays solid there. That is the finished state, not a fault.
- **A client component without a saved place must draw the same HTML as the server**, so `ChapterList` uses a server snapshot of `null`.

## Files

| File | Change |
|---|---|
| `src/app/globals.css` | The motion part: names, keyframes, reduced motion |
| `src/components/page-motion.tsx` (new) | `PageIn` and `SkeletonOut` |
| `src/components/filter-row.tsx` (new) | One line of filter chips that swipes sideways |
| `src/components/{site-header,site-nav,mobile-nav}.tsx` | Clear top bar, sliding pill |
| `src/components/{card-styles,poster-card,frame-card,chip-link,title-grid,scroll-track,home-row}.*`, `ui/skeleton.tsx` | Shared effects |
| `src/components/{featured-carousel,featured-slide,title-backdrop}.tsx` | The banner and the light of a cover |
| `src/components/{grid-skeleton,search-form}.tsx`, pages and `loading.tsx` of home, Browse, Videos, Albums and Search | Lists |
| `src/app/(site)/titles/[slug]/{page,loading}.tsx`, `src/components/chapter-list.tsx` | The page of a comic |
| `src/components/{video-details,album-details,photo-gallery}.tsx` | Videos and albums |
| `src/components/reader/reader.tsx`, `src/app/login/login-backdrop.tsx`, `src/app/(site)/account/page.tsx` | Reader, login and account |
| `src/messages/en.ts` | One new text, `titleDetail.chapterPassed` |
| `e2e/motion.spec.ts` (new) | What the design promises, at three widths |
| `scripts/draw-covers.ts`, `scripts/check-look.ts` (new) | Pictures to judge by, contrast and frame times |

The diffs below are real patches that leave out changes of indentation. Save one to a file and apply it with `git apply --ignore-whitespace <file>`, then run `pnpm exec prettier --write` on the files it names.

## Before Task 1

The project folder lies in iCloud, which makes copies of files while a server runs. Work in a worktree outside it, with its own database:

```bash
git worktree add ~/code/own_space-phase-18 -b phase-18-build phase-18-lively-cinema
docker exec own_space-db-1 createdb -U app comic_video_phase18_test
cd ~/code/own_space-phase-18 && cp .env.example .env && pnpm install --frozen-lockfile
```

In `.env`: `DATABASE_URL` and `TEST_DATABASE_URL` both name `comic_video_phase18_test`, `STORAGE_DRIVER=local`, `VIDEO_DRIVER=local`, and a random `SESSION_SECRET` (`openssl rand -base64 48`). Never point them at the owner's database.

`pnpm exec tsx e2e/prepare-database.ts` fills the database. Run it once now, since the server starts before Playwright's own setup.

---

### Task 1: The motion part and the frame of every page

**Files:**
- Create: `src/components/page-motion.tsx`, `e2e/motion.spec.ts`
- Modify: `src/app/globals.css`, `src/components/ui/skeleton.tsx`, `src/components/site-header.tsx`, `src/components/site-nav.tsx`, `src/components/mobile-nav.tsx`, `src/components/card-styles.ts`, `src/components/chip-link.tsx`, `src/components/poster-card.tsx`, `src/components/frame-card.tsx`, `src/components/title-grid.tsx`

**Interfaces:**
- Produces, as class names: `press`, `shimmer`, `site-header`, `mobile-nav`, `hero-slide`, `hero-art`, `hero-copy`, `hero-drift`, `reveal`, `reveal-items` (on the list, moves its `li`), `shelf` (on the row, moves its `li`), `cover-land`, `wall-drift`, `read-line`, and the variable `--ease-soft`.
- Produces: `PageIn({ children })` and `SkeletonOut({ children })` from `@/components/page-motion`.
- Produces in the test file: `open(page, path)` and `runningAnimations(page)`, used by the tests of later tasks.

- [x] **Step 1: Write the failing tests** in `e2e/motion.spec.ts`

```ts
import { expect, test, type Page } from "@playwright/test";
import { messages } from "../src/messages/en";
import { LOGGED_OUT_STATE } from "./support/accounts";

const PHONE_MAX_WIDTH = 767;
const COMIC = "/titles/lantern-street";
const PAGES = [
  "/",
  "/browse",
  "/videos",
  "/albums",
  "/search?q=lantern",
  COMIC,
  "/titles/behind-the-pages",
  "/titles/harbor-at-first-light",
] as const;

/** The page itself, not its skeleton, which has no level 1 heading. */
async function open(page: Page, path: string) {
  await page.goto(path);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
}

const runningAnimations = (page: Page) =>
  page.evaluate(() =>
    document
      .getAnimations()
      .filter((animation) => animation.playState === "running")
      .map((animation) => (animation as CSSAnimation).animationName),
  );

test("no page scrolls sideways", async ({ page }) => {
  for (const path of PAGES) {
    await open(page, path);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow, path).toBeLessThanOrEqual(0);
  }
});

test("nothing moves by itself with reduced motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const path of PAGES) {
    await open(page, path);
    expect(await runningAnimations(page), path).toEqual([]);
  }
});

test("the bottom bar marks the page that is open", async ({
  page,
  viewport,
}) => {
  test.skip(viewport!.width > PHONE_MAX_WIDTH);
  await open(page, "/");
  const bar = page.getByRole("navigation", { name: messages.a11y.mainNav });
  for (const label of [
    messages.nav.albums,
    messages.nav.browse,
    messages.nav.home,
  ]) {
    const tab = bar.getByRole("link", { name: label, exact: true });
    await tab.click();
    await expect(tab).toHaveAttribute("aria-current", "page");
    // The pill has arrived when both have the same middle.
    await expect(async () => {
      const middle = (box: { x: number; width: number } | null) =>
        box!.x + box!.width / 2;
      const pill = await page.getByTestId("nav-pill").boundingBox();
      const icon = await tab.locator("svg").boundingBox();
      expect(Math.abs(middle(pill) - middle(icon))).toBeLessThan(2);
    }).toPass({ timeout: 5000 });
  }
  await open(page, COMIC);
  await expect(page.getByTestId("nav-pill")).toHaveCSS("opacity", "0");
});
```

- [x] **Step 2: Run them**

Run: `pnpm e2e e2e/motion.spec.ts --project=w360 --workers=2`
Expected: "the bottom bar marks the page that is open" fails, since there is no `nav-pill`. The other two pass already and guard the rest of the work.

- [x] **Step 3: Add the motion part** at the end of `src/app/globals.css`

```css
/*
 * Motion. Three rules hold everywhere:
 * - only transform, translate, scale and opacity move, so phones stay smooth;
 * - text is never hidden while it waits for an animation;
 * - "reduce motion" switches all of it off, and a browser without scroll
 *   timelines simply shows the finished state.
 */
:root {
  --ease-soft: cubic-bezier(0.2, 0, 0, 1);
}

@utility press {
  transition: scale 160ms var(--ease-soft);
  &:active {
    scale: 0.965;
    transition-duration: 60ms;
  }
  @media (prefers-reduced-motion: reduce) {
    transition: none;
    &:active {
      scale: 1;
    }
  }
}

@layer components {
  /* Loading boxes: light that passes over, instead of blinking. */
  .shimmer {
    position: relative;
    overflow: hidden;
  }
  .shimmer::after {
    content: "";
    position: absolute;
    inset: 0;
    background: linear-gradient(
      100deg,
      transparent 20%,
      rgb(255 255 255 / 0.08) 50%,
      transparent 80%
    );
    transform: translateX(-100%);
    animation: shimmer 1.5s ease-in-out infinite;
  }

  /* The bar at the top: solid by default, clear over a banner (see below). */
  .site-header::before {
    content: "";
    position: absolute;
    inset: 0;
    z-index: -1;
    border-bottom: 1px solid var(--border);
    background: var(--background);
  }

  .site-header {
    view-transition-name: site-header;
  }
  .mobile-nav {
    view-transition-name: mobile-nav;
  }

  /* Only shown where the browser can move it; see below. */
  .read-line {
    display: none;
  }

  /* One slide of the banner is the clock for everything inside it. */
  .hero-slide {
    view-timeline: --slide inline;
  }
}

@keyframes shimmer {
  to {
    transform: translateX(100%);
  }
}
@keyframes header-solid {
  from {
    opacity: 0;
  }
}
@keyframes hero-depth {
  to {
    translate: 0 5rem;
    scale: 1.06;
    opacity: 0.25;
  }
}
@keyframes hero-swipe {
  from {
    transform: translateX(-28%);
  }
  to {
    transform: translateX(28%);
  }
}
@keyframes hero-copy {
  from {
    transform: translateX(22%);
    opacity: 0;
  }
  35%,
  65% {
    opacity: 1;
  }
  to {
    transform: translateX(-22%);
    opacity: 0;
  }
}
@keyframes hero-drift {
  to {
    scale: 1.08;
  }
}
@keyframes reveal {
  from {
    translate: 0 2.5rem;
    scale: 0.94;
    opacity: 0.35;
  }
}
@keyframes shelf-in {
  from {
    scale: 0.88;
    opacity: 0.45;
  }
}
@keyframes shelf-out {
  to {
    scale: 0.88;
    opacity: 0.45;
  }
}
@keyframes cover-land {
  from {
    transform: perspective(60rem) translateY(1.75rem) rotateX(14deg) scale(0.94);
  }
}
@keyframes sheen {
  from {
    transform: translateX(-130%) skewX(-18deg);
  }
  to {
    transform: translateX(330%) skewX(-18deg);
  }
}
@keyframes wall-drift {
  from {
    transform: translate(1.5rem, 1.5rem);
  }
  to {
    transform: translate(-1.5rem, -1.5rem);
  }
}
@keyframes read-line {
  from {
    transform: scaleX(0);
  }
}
@keyframes page-in {
  from {
    translate: 0 1rem;
    opacity: 0;
  }
}
@keyframes page-out {
  to {
    opacity: 0;
  }
}

@media (prefers-reduced-motion: reduce) {
  .shimmer::after {
    animation: none;
  }
  ::view-transition-old(*),
  ::view-transition-new(*),
  ::view-transition-group(*) {
    animation: none !important;
  }
}

@media (prefers-reduced-motion: no-preference) {
  /* A slow push towards the picture, only on the slide that is showing. */
  .hero-drift {
    animation: hero-drift 14s ease-in-out infinite alternate;
  }
  [inert] .hero-drift {
    animation-play-state: paused;
  }

  .wall-drift {
    animation: wall-drift 40s ease-in-out infinite alternate;
  }

  .cover-land {
    animation: cover-land 620ms var(--ease-soft) backwards;
  }
  .cover-land::after {
    content: "";
    position: absolute;
    inset: 0;
    width: 45%;
    background: linear-gradient(
      90deg,
      transparent,
      rgb(255 255 255 / 0.28),
      transparent
    );
    transform: translateX(-130%) skewX(-18deg);
    animation: sheen 900ms 380ms var(--ease-soft) forwards;
  }

  @supports (animation-timeline: view()) {
    .site-header::before {
      animation: header-solid linear both;
      animation-timeline: scroll(root);
      animation-range: 0 7rem;
    }

    .read-line {
      display: block;
      transform-origin: left;
      animation: read-line linear both;
      animation-timeline: scroll(root);
    }

    .hero-art {
      animation:
        hero-depth linear both,
        hero-swipe linear both;
      animation-timeline: scroll(root), --slide;
      animation-range:
        0 32rem,
        cover;
    }
    .hero-copy {
      animation: hero-copy linear both;
      animation-timeline: --slide;
      animation-range: cover;
    }

    .reveal,
    .reveal-items > li {
      animation: reveal ease-out both;
      animation-timeline: view();
      animation-range: entry 0% entry 90%;
    }

    /* Cards grow as they come in from the side and shrink as they leave. */
    .shelf > li {
      animation:
        shelf-in ease-out backwards,
        shelf-out ease-in forwards;
      animation-timeline: view(inline), view(inline);
      animation-range: entry, exit;
    }
  }
}

::view-transition {
  /* Taps during a transition reach the page. */
  pointer-events: none;
}
::view-transition-old(.page-out) {
  animation: page-out 130ms ease-in both;
}
::view-transition-new(.page-in) {
  animation: page-in 420ms var(--ease-soft) both;
}
/* The bars stay where they are while the page between them changes. */
::view-transition-group(site-header),
::view-transition-group(mobile-nav) {
  animation: none;
  z-index: 100;
}
::view-transition-old(site-header),
::view-transition-old(mobile-nav) {
  display: none;
}
::view-transition-new(site-header),
::view-transition-new(mobile-nav) {
  animation: none;
}
```

- [x] **Step 4: Create** `src/components/page-motion.tsx`

```tsx
import { ViewTransition } from "react";

/** The page itself: rises into place when it takes over from its skeleton. */
export function PageIn({ children }: { children: React.ReactNode }) {
  return (
    <ViewTransition enter="page-in" default="none">
      {children}
    </ViewTransition>
  );
}

/** A loading skeleton: fades out quickly to make room for the page. */
export function SkeletonOut({ children }: { children: React.ReactNode }) {
  return (
    <ViewTransition exit="page-out" default="none">
      {children}
    </ViewTransition>
  );
}
```

- [x] **Step 5: Change the frame and the cards**

```diff
--- a/src/components/card-styles.ts
+++ b/src/components/card-styles.ts
@@ -1,7 +1,7 @@
 /** The picture box of every card: same edge, same hover, in both shapes. */
 export const CARD_BOX_CLASS =
-  "relative overflow-hidden rounded-md bg-card ring-1 ring-white/10 transition-shadow duration-200 group-hover:ring-2 group-hover:ring-primary/70 motion-reduce:transition-none";
+  "relative overflow-hidden rounded-md bg-card ring-1 ring-white/10 transition-[box-shadow,translate] duration-300 ease-[var(--ease-soft)] group-hover:shadow-xl group-hover:shadow-black/60 group-hover:ring-2 group-hover:ring-primary/70 pointer-fine:group-hover:-translate-y-1 motion-reduce:transition-none motion-reduce:group-hover:translate-y-0";
 
 /** The picture inside the box grows a little on hover. */
 export const CARD_ART_CLASS =
-  "transition-transform duration-300 group-hover:scale-105 motion-reduce:transition-none motion-reduce:group-hover:scale-100";
+  "transition-[scale] duration-500 ease-[var(--ease-soft)] group-hover:scale-[1.07] motion-reduce:transition-none motion-reduce:group-hover:scale-100";
--- a/src/components/chip-link.tsx
+++ b/src/components/chip-link.tsx
@@ -15,5 +15,5 @@ export function ChipLink({ href, active, children }: ChipLinkProps) {
       aria-current={active ? "true" : undefined}
       className={cn(
-        "inline-flex h-9 items-center rounded-full border px-4 text-sm whitespace-nowrap",
+        "press inline-flex h-9 items-center rounded-full border px-4 text-sm whitespace-nowrap",
         active
           ? "border-primary bg-primary text-primary-foreground"
--- a/src/components/frame-card.tsx
+++ b/src/components/frame-card.tsx
@@ -54,5 +54,5 @@ export function FrameCard({
       data-card
       className={cn(
-        "group block scroll-mx-4 rounded-md outline-offset-4",
+        "group press block scroll-mx-4 rounded-md outline-offset-4",
         className,
       )}
--- a/src/components/mobile-nav.tsx
+++ b/src/components/mobile-nav.tsx
@@ -16,14 +16,37 @@ const NAV_ITEMS = [
 ] as const;
 
+/** Where the pill stands for each tab. Whole class names, so Tailwind finds them. */
+const PILL_POSITIONS = [
+  "translate-x-0",
+  "translate-x-full",
+  "translate-x-[200%]",
+  "translate-x-[300%]",
+  "translate-x-[400%]",
+] as const;
+
 /** Bottom tab bar below 768 px. */
 export function MobileNav() {
   const pathname = usePathname();
+  const activeIndex = NAV_ITEMS.findIndex(({ href }) =>
+    isActivePath(href, pathname),
+  );
 
   return (
     <nav
       aria-label={messages.a11y.mainNav}
-      className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-card/95 backdrop-blur pb-[env(safe-area-inset-bottom)] md:hidden"
+      className="mobile-nav fixed inset-x-0 bottom-0 z-40 border-t border-border bg-card pb-[env(safe-area-inset-bottom)] md:hidden"
+    >
+      {/* One pill that slides to the page that opens. */}
+      <span
+        aria-hidden="true"
+        data-testid="nav-pill"
+        className={cn(
+          "absolute top-1.5 left-0 grid w-1/5 place-items-center transition-[translate,opacity] duration-[380ms] ease-[var(--ease-soft)] motion-reduce:transition-none",
+          activeIndex < 0 ? "opacity-0" : PILL_POSITIONS[activeIndex],
+        )}
       >
-      <ul className="grid h-16 grid-cols-5">
+        <span className="h-8 w-14 rounded-full bg-primary/20" />
+      </span>
+      <ul className="relative grid h-16 grid-cols-5">
         {NAV_ITEMS.map(({ href, label, Icon }) => {
           const active = isActivePath(href, pathname);
@@ -34,5 +57,5 @@ export function MobileNav() {
                 aria-current={active ? "page" : undefined}
                 className={cn(
-                  "flex h-full flex-col items-center justify-center gap-1 text-[11px] font-medium -outline-offset-4",
+                  "press flex h-full flex-col items-center gap-1.5 pt-3 text-[11px] font-medium -outline-offset-4",
                   active ? "text-primary" : "text-muted-foreground",
                 )}
--- a/src/components/poster-card.tsx
+++ b/src/components/poster-card.tsx
@@ -27,5 +27,5 @@ export function PosterCard({
       data-card
       className={cn(
-        "group block scroll-mx-4 rounded-md outline-offset-4",
+        "group press block scroll-mx-4 rounded-md outline-offset-4",
         className,
       )}
--- a/src/components/site-header.tsx
+++ b/src/components/site-header.tsx
@@ -11,5 +11,5 @@ import { messages } from "@/messages/en";
 export function SiteHeader() {
   return (
-    <header className="sticky top-0 z-40 border-b border-border/60 bg-background/85 backdrop-blur">
+    <header className="site-header sticky top-0 z-40">
       <div className="mx-auto flex h-14 max-w-6xl items-center gap-3 px-4 md:gap-6 md:px-8">
         <Link
@@ -29,5 +29,5 @@ export function SiteHeader() {
           href={routes.search}
           aria-label={messages.nav.search}
-          className="ml-auto grid size-10 place-items-center rounded-md text-muted-foreground hover:bg-secondary hover:text-foreground"
+          className="press ml-auto grid size-10 place-items-center rounded-md text-foreground/80 hover:bg-secondary hover:text-foreground"
         >
           <Search className="size-5" aria-hidden="true" />
@@ -42,5 +42,5 @@ export function SiteHeader() {
           aria-label={messages.account.title}
           title={messages.account.title}
-          className="grid size-10 place-items-center rounded-md text-muted-foreground hover:bg-secondary hover:text-foreground"
+          className="press grid size-10 place-items-center rounded-md text-foreground/80 hover:bg-secondary hover:text-foreground"
         >
           <CircleUserRound className="size-5" aria-hidden="true" />
--- a/src/components/site-nav.tsx
+++ b/src/components/site-nav.tsx
@@ -28,8 +28,8 @@ export function SiteNav() {
                 aria-current={active ? "page" : undefined}
                 className={cn(
-                  "block rounded-md px-3 py-2 font-medium",
+                  "press block rounded-full px-3.5 py-2 font-medium",
                   active
-                    ? "bg-secondary text-foreground"
-                    : "text-muted-foreground hover:text-foreground",
+                    ? "bg-foreground/10 text-foreground"
+                    : "text-foreground/75 hover:text-foreground",
                 )}
               >
--- a/src/components/title-grid.tsx
+++ b/src/components/title-grid.tsx
@@ -32,5 +32,5 @@ export function TitleGrid({ items, nextHref, emptyMessage }: TitleGridProps) {
   return (
     <>
-      <ul className={GRID_CLASS[shape]}>
+      <ul className={cn("reveal-items", GRID_CLASS[shape])}>
         {items.map((item) => {
           const card = toCardTitle(item);
--- a/src/components/ui/skeleton.tsx
+++ b/src/components/ui/skeleton.tsx
@@ -5,5 +5,5 @@ function Skeleton({ className, ...props }: React.ComponentProps<"div">) {
     <div
       data-slot="skeleton"
-      className={cn("animate-pulse rounded-md bg-muted", className)}
+      className={cn("shimmer rounded-md bg-muted", className)}
       {...props}
     />
```

- [x] **Step 6: Run the tests and the checks**

Run: `pnpm e2e e2e/motion.spec.ts --project=w360 --workers=2 && pnpm check`
Expected: all pass.

- [x] **Step 7: Commit**

```bash
git add src e2e/motion.spec.ts
git commit -m "feat(ui): shared motion, a clear top bar and a sliding tab marker"
```

### Task 2: Home

**Files:**
- Modify: `src/components/featured-carousel.tsx`, `src/components/featured-slide.tsx`, `src/components/title-backdrop.tsx`, `src/components/home-row.tsx`, `src/components/scroll-track.tsx`, `src/app/(site)/page.tsx`, `src/app/(site)/loading.tsx`
- Test: `e2e/motion.spec.ts`

**Interfaces:**
- Consumes: the class names of Task 1, `PageIn`, `SkeletonOut`.
- Produces: `TitleBackdrop` reaches 3.5rem above its parent, behind the clear top bar. Its parent must be `relative isolate` and must not clip.

- [x] **Step 1: Write the failing test**

```ts
test("the banner picture moves when motion is allowed", async ({ page }) => {
  await open(page, "/");
  expect(await runningAnimations(page)).toContain("hero-drift");
});
```

- [x] **Step 2: Run it**

Run: `pnpm e2e e2e/motion.spec.ts --project=w360 --workers=2`
Expected: the new test fails, because no `hero-drift` runs.

- [x] **Step 3: Change the banner, the rows and the page.** The shade behind the text belongs to the text block, so it holds on a white cover too.

```diff
--- a/src/app/(site)/loading.tsx
+++ b/src/app/(site)/loading.tsx
@@ -4,4 +4,5 @@ import {
 } from "@/components/card-skeletons";
 import { ROW_ITEM_WIDTH, ROW_TRACK_CLASS } from "@/components/home-row";
+import { SkeletonOut } from "@/components/page-motion";
 import { Skeleton } from "@/components/ui/skeleton";
 import { messages } from "@/messages/en";
@@ -26,6 +27,7 @@ function RowSkeleton({ shape }: { shape: "poster" | "frame" }) {
 export default function Loading() {
   return (
+    <SkeletonOut>
       <div role="status" aria-label={messages.a11y.loading}>
-      <div className="mx-auto flex h-[31rem] max-w-6xl flex-col justify-end px-4 pb-14 md:h-[30rem] md:justify-center md:px-8">
+        <div className="mx-auto flex h-[32.5rem] max-w-6xl flex-col justify-end px-4 pb-14 md:h-[32.5rem] md:justify-center md:px-8">
           <Skeleton className="h-10 w-3/4 max-w-xl motion-reduce:animate-none" />
           <Skeleton className="mt-4 h-4 w-32 motion-reduce:animate-none" />
@@ -38,4 +40,5 @@ export default function Loading() {
         </div>
       </div>
+    </SkeletonOut>
   );
 }
--- a/src/app/(site)/page.tsx
+++ b/src/app/(site)/page.tsx
@@ -1,4 +1,5 @@
 import { FeaturedCarousel } from "@/components/featured-carousel";
 import { FeaturedSlide } from "@/components/featured-slide";
+import { PageIn } from "@/components/page-motion";
 import { FrameTrack, HomeRow, PosterMosaic } from "@/components/home-row";
 import { RecentRow } from "@/components/recent-row";
@@ -25,5 +26,6 @@ export default async function HomePage() {
 
   return (
-    <>
+    <PageIn>
+      <div>
         {featured.length > 0 ? (
           <FeaturedCarousel
@@ -75,5 +77,6 @@ export default async function HomePage() {
           ) : null}
         </div>
-    </>
+      </div>
+    </PageIn>
   );
 }
--- a/src/components/featured-carousel.tsx
+++ b/src/components/featured-carousel.tsx
@@ -9,5 +9,5 @@ type Slide = { slug: string; name: string; content: React.ReactNode };
 
 const ARROW_CLASS =
-  "hidden size-10 place-items-center rounded-full bg-black/60 text-white hover:bg-black/80 disabled:opacity-40 md:grid";
+  "hidden size-10 place-items-center rounded-full bg-black/60 text-white press hover:bg-black/80 disabled:opacity-40 md:grid";
 
 /**
@@ -30,5 +30,5 @@ export function FeaturedCarousel({ slides }: { slides: Slide[] }) {
 
   return (
-    <section aria-label={messages.home.featured} className="relative">
+    <section aria-label={messages.home.featured} className="relative -mt-14">
       <ul
         ref={track}
@@ -61,7 +61,7 @@ export function FeaturedCarousel({ slides }: { slides: Slide[] }) {
                 <span
                   className={cn(
-                    "h-1.5 rounded-full transition-[width] duration-200 motion-reduce:transition-none",
+                    "h-1.5 rounded-full transition-[width,background-color] duration-300 ease-[var(--ease-soft)] motion-reduce:transition-none",
                     index === current
-                      ? "w-6 bg-primary"
+                      ? "w-8 bg-primary"
                       : "w-1.5 bg-white/50 group-hover/dot:bg-white",
                   )}
--- a/src/components/featured-slide.tsx
+++ b/src/components/featured-slide.tsx
@@ -16,4 +16,12 @@ type FeaturedSlideProps = {
 };
 
+/**
+ * The shade behind the text. It belongs to the text and grows with it, so a
+ * long name stays readable on a white cover too. Wider than the slide, so its
+ * sides never show while swiping.
+ */
+const SHADE_CLASS =
+  "relative before:absolute before:-inset-x-full before:-top-24 before:-bottom-14 before:-z-10 before:bg-gradient-to-t before:from-background before:from-25% before:via-background/75 before:via-75% before:to-transparent md:before:-inset-x-32 md:before:-inset-y-24 md:before:bg-none md:before:bg-[radial-gradient(closest-side,var(--background),transparent)] md:before:opacity-50";
+
 /**
  * One title of the home banner. On a phone the cover fills the banner behind
@@ -29,15 +37,15 @@ export function FeaturedSlide({ title, first }: FeaturedSlideProps) {
 
   return (
-    <div className="relative isolate h-[31rem] overflow-hidden md:h-[30rem]">
+    <div className="hero-slide relative isolate h-[36rem] overflow-hidden md:h-[36rem]">
       <TitleBackdrop title={title} />
 
-      <div className="mx-auto flex h-full max-w-6xl flex-col justify-end gap-12 px-4 pb-14 md:flex-row-reverse md:items-center md:justify-between md:px-8 md:pt-6">
+      <div className="mx-auto flex h-full max-w-6xl flex-col justify-end gap-12 px-4 pb-14 md:flex-row-reverse md:items-center md:justify-between md:px-8 md:pt-16">
         <div
           className={cn(
-            "absolute inset-x-0 top-0 -z-10 [mask-image:linear-gradient(to_bottom,black_45%,transparent)]",
+            "hero-art absolute inset-x-0 top-0 -z-10 [mask-image:linear-gradient(to_bottom,black_55%,transparent)]",
             "md:static md:z-0 md:shrink-0 md:overflow-hidden md:rounded-lg md:shadow-2xl md:ring-1 md:shadow-black/70 md:ring-white/10 md:[mask-image:none]",
             isVideo
-              ? "aspect-video md:w-[26rem] lg:w-[34rem]"
-              : "h-[26rem] md:aspect-[2/3] md:h-[23rem]",
+              ? "h-[25rem] md:aspect-video md:h-auto md:w-[26rem] lg:w-[36rem]"
+              : "h-[33rem] md:aspect-[2/3] md:h-[27rem]",
           )}
         >
@@ -47,15 +55,15 @@ export function FeaturedSlide({ title, first }: FeaturedSlideProps) {
             decorative
             priority={first}
-            className="object-top"
+            className="hero-drift object-top"
           />
         </div>
 
-        {/* On a phone the text lies on the cover, so darken what is behind it. */}
+        {/* Keeps the clear top bar readable. */}
         <div
           aria-hidden="true"
-          className="absolute inset-x-0 bottom-0 -z-10 h-[27rem] bg-gradient-to-t from-background from-35% via-background/75 via-70% to-transparent md:hidden"
+          className="absolute inset-x-0 top-0 -z-10 h-28 bg-gradient-to-b from-background/85 via-background/60 via-45% to-transparent"
         />
 
-        <div className="min-w-0 max-w-xl">
+        <div className={cn("hero-copy min-w-0 max-w-xl", SHADE_CLASS)}>
           <p className="flex items-center gap-2 text-sm font-medium text-foreground">
             <TypeIcon className="size-4 text-primary" aria-hidden="true" />
@@ -76,5 +84,5 @@ export function FeaturedSlide({ title, first }: FeaturedSlideProps) {
             className={cn(
               buttonVariants({ size: "lg" }),
-              "mt-5 h-11 px-6 text-base",
+              "press mt-5 h-12 rounded-full px-7 text-base",
             )}
           >
--- a/src/components/home-row.tsx
+++ b/src/components/home-row.tsx
@@ -51,5 +51,5 @@ export function HomeRow({
         <h2
           id={headingId}
-          className="font-heading text-xl font-semibold md:text-2xl"
+          className="font-heading text-2xl font-semibold md:text-3xl"
         >
           {heading}
@@ -58,8 +58,11 @@ export function HomeRow({
           <Link
             href={seeAllHref}
-            className="flex shrink-0 items-center gap-0.5 rounded-sm text-sm text-muted-foreground hover:text-primary"
+            className="group/all flex shrink-0 items-center gap-0.5 rounded-sm text-sm text-muted-foreground hover:text-primary"
           >
             {messages.home.seeAll}
-            <ChevronRight className="size-4" aria-hidden="true" />
+            <ChevronRight
+              className="size-4 transition-transform group-hover/all:translate-x-1 motion-reduce:transition-none"
+              aria-hidden="true"
+            />
           </Link>
         ) : null}
@@ -68,5 +71,5 @@ export function HomeRow({
         <EmptyState message={messages.home.emptyRow} className="mx-4 md:mx-8" />
       ) : (
-        children
+        <div className="reveal">{children}</div>
       )}
     </section>
--- a/src/components/scroll-track.tsx
+++ b/src/components/scroll-track.tsx
@@ -22,5 +22,5 @@ export function ScrollTrack({
 }) {
   return (
-    <ul onFocus={revealFocusedCard} className={className}>
+    <ul onFocus={revealFocusedCard} className={`shelf ${className}`}>
       {children}
     </ul>
--- a/src/components/title-backdrop.tsx
+++ b/src/components/title-backdrop.tsx
@@ -8,12 +8,17 @@ export function TitleBackdrop({
 }) {
   return (
-    <div aria-hidden="true" className="absolute inset-0 -z-10 overflow-hidden">
+    <div
+      aria-hidden="true"
+      className="absolute inset-x-0 -top-14 bottom-0 -z-10 overflow-hidden"
+    >
       <TitleCover
         title={title}
         ratio="2:3"
         decorative
-        className="scale-125 opacity-60 blur-3xl"
+        className="scale-125 opacity-90 blur-3xl brightness-60 saturate-150"
       />
-      <div className="absolute inset-0 bg-gradient-to-t from-background via-background/70 to-background/20" />
+      <div className="absolute inset-0 bg-gradient-to-t from-background via-background/55 to-background/10" />
+      {/* Keeps the clear top bar readable. */}
+      <div className="absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-background/80 to-transparent" />
     </div>
   );
```

- [x] **Step 4: Run the tests**

Run: `pnpm e2e e2e/motion.spec.ts e2e/home.spec.ts --project=w360 --project=w768 --project=w1280 --workers=2`
Expected: all pass. "keyboard focus is visible and scrolls into view" in `home.spec.ts` already checks that a `shelf` row brings the whole focused card into view.

- [x] **Step 5: Commit**

```bash
git add src e2e/motion.spec.ts
git commit -m "feat(home): a deeper banner and rows that move with the finger"
```

### Task 3: Browse, Videos, Albums and Search

**Files:**
- Create: `src/components/filter-row.tsx`
- Modify: `src/components/grid-skeleton.tsx`, `src/components/search-form.tsx`, and `page.tsx` and `loading.tsx` in `src/app/(site)/{browse,videos,albums,search}/`
- Test: `e2e/motion.spec.ts`

**Interfaces:**
- Consumes: `PageIn`, `SkeletonOut`, `press`, `reveal-items`.
- Produces: `FilterRow({ label?, children })`, whose children are `li`; `GridSkeleton({ heading, children })`; `FilterRowSkeleton()`.

- [x] **Step 1: Write the failing tests**

```ts
test("cards start in the upper half of a phone screen", async ({
  page,
  viewport,
}) => {
  test.skip(viewport!.width > PHONE_MAX_WIDTH);
  for (const path of ["/browse", "/videos", "/albums"]) {
    await open(page, path);
    const box = await page.locator("[data-card]").first().boundingBox();
    expect(box!.y, path).toBeLessThan(viewport!.height / 2);
  }
});

test("the active filter is scrolled into view", async ({ page }) => {
  await open(page, "/browse?genre=tutorial");
  const chip = page.getByRole("link", { name: "Tutorial", exact: true });
  await expect(chip).toHaveAttribute("aria-current", "true");
  await expect(chip).toBeInViewport({ ratio: 1 });
});
```

- [x] **Step 2: Run them**

Run: `pnpm e2e e2e/motion.spec.ts --project=w360 --workers=2`
Expected: "cards start in the upper half of a phone screen" fails at `/browse`. The second passes while the chips still wrap, and guards the new row.

- [x] **Step 3: Create** `src/components/filter-row.tsx`

```tsx
"use client";

import { useEffect, useRef } from "react";

/** Filter chips on one line that swipes sideways, with the active one in view. */
export function FilterRow({
  label,
  children,
}: {
  /** Only when the element around it has no name of its own. */
  label?: string;
  children: React.ReactNode;
}) {
  const row = useRef<HTMLUListElement>(null);
  useEffect(() => {
    const el = row.current;
    const active = el?.querySelector<HTMLElement>("[aria-current]");
    if (!el || !active) return;
    // Not scrollIntoView(), which could also move the page.
    const { left, width } = active.getBoundingClientRect();
    const box = el.getBoundingClientRect();
    el.scrollLeft += left - box.left - (box.width - width) / 2;
  });
  return (
    <ul
      ref={row}
      aria-label={label}
      className="-mx-4 flex gap-2 overflow-x-auto px-4 py-1 [mask-image:linear-gradient(to_right,transparent,black_1rem,black_calc(100%-2.5rem),transparent)] [scrollbar-width:none] md:-mx-8 md:px-8"
    >
      {children}
    </ul>
  );
}
```

- [x] **Step 4: Use it on the pages, and give each skeleton the shape of its page**

```diff
--- a/src/app/(site)/albums/loading.tsx
+++ b/src/app/(site)/albums/loading.tsx
@@ -1,5 +1,12 @@
-import { GridSkeleton } from "@/components/grid-skeleton";
+import { FilterRowSkeleton, GridSkeleton } from "@/components/grid-skeleton";
+import { messages } from "@/messages/en";
 
 export default function Loading() {
-  return <GridSkeleton />;
+  return (
+    <GridSkeleton heading={messages.nav.albums}>
+      <div className="mt-4">
+        <FilterRowSkeleton />
+      </div>
+    </GridSkeleton>
+  );
 }
--- a/src/app/(site)/albums/page.tsx
+++ b/src/app/(site)/albums/page.tsx
@@ -1,3 +1,5 @@
 import { ChipLink } from "@/components/chip-link";
+import { FilterRow } from "@/components/filter-row";
+import { PageIn } from "@/components/page-motion";
 import { TitleGrid } from "@/components/title-grid";
 import { listTitlesInput } from "@/lib/catalog-schemas";
@@ -29,10 +31,13 @@ export default async function AlbumsPage({
 
   return (
-    <div className="mx-auto max-w-6xl px-4 pt-8 md:px-8">
-      <h1 className="font-heading text-3xl font-bold">{messages.nav.albums}</h1>
+    <PageIn>
+      <div className="mx-auto max-w-6xl px-4 pt-6 md:px-8 md:pt-8">
+        <h1 className="font-heading text-4xl font-bold">
+          {messages.nav.albums}
+        </h1>
 
         {genres.length > 0 ? (
-        <nav aria-label={messages.album.genres} className="mt-6">
-          <ul className="flex flex-wrap gap-2">
+          <nav aria-label={messages.album.genres} className="mt-4">
+            <FilterRow>
               <li>
                 <ChipLink href={routes.albums} active={genre === undefined}>
@@ -50,9 +55,9 @@ export default async function AlbumsPage({
                 </li>
               ))}
-          </ul>
+            </FilterRow>
           </nav>
         ) : null}
 
-      <div className="mt-8">
+        <div className="mt-5">
           <TitleGrid
             items={page.items}
@@ -66,4 +71,5 @@ export default async function AlbumsPage({
         </div>
       </div>
+    </PageIn>
   );
 }
--- a/src/app/(site)/browse/loading.tsx
+++ b/src/app/(site)/browse/loading.tsx
@@ -1,5 +1,14 @@
-import { GridSkeleton } from "@/components/grid-skeleton";
+import { FilterRowSkeleton, GridSkeleton } from "@/components/grid-skeleton";
+import { Skeleton } from "@/components/ui/skeleton";
+import { messages } from "@/messages/en";
 
 export default function Loading() {
-  return <GridSkeleton />;
+  return (
+    <GridSkeleton heading={messages.browse.title}>
+      <div className="mt-5 grid grid-cols-1 gap-3">
+        <Skeleton className="h-11 rounded-full sm:w-96" />
+        <FilterRowSkeleton />
+      </div>
+    </GridSkeleton>
+  );
 }
--- a/src/app/(site)/browse/page.tsx
+++ b/src/app/(site)/browse/page.tsx
@@ -1,7 +1,11 @@
+import Link from "next/link";
 import { ChipLink } from "@/components/chip-link";
+import { FilterRow } from "@/components/filter-row";
+import { PageIn } from "@/components/page-motion";
 import { TitleGrid } from "@/components/title-grid";
 import { listTitlesInput } from "@/lib/catalog-schemas";
 import { routes } from "@/lib/routes";
 import { firstParam } from "@/lib/search-params";
+import { cn } from "@/lib/utils";
 import { messages } from "@/messages/en";
 import { requireUser } from "@/server/auth/require";
@@ -34,6 +38,7 @@ export default async function BrowsePage({
 
   return (
-    <div className="mx-auto max-w-6xl px-4 pt-8 md:px-8">
-      <h1 className="font-heading text-3xl font-bold">
+    <PageIn>
+      <div className="mx-auto max-w-6xl px-4 pt-6 md:px-8 md:pt-8">
+        <h1 className="font-heading text-4xl font-bold">
           {messages.browse.title}
         </h1>
@@ -41,23 +46,26 @@ export default async function BrowsePage({
         <nav
           aria-label={messages.browse.title}
-        className="mt-6 flex flex-col gap-3"
+          className="mt-5 grid grid-cols-1 gap-3"
         >
-        <ul className="flex flex-wrap gap-2">
+          <ul className="grid grid-cols-4 rounded-full bg-card p-1 ring-1 ring-border sm:w-96">
             {types.map((t) => (
               <li key={t.label}>
-              <ChipLink
+                <Link
                   href={routes.browseWith({ type: t.value, genre })}
-                active={type === t.value}
+                  aria-current={type === t.value ? "true" : undefined}
+                  className={cn(
+                    "press grid h-9 place-items-center rounded-full text-sm font-medium",
+                    type === t.value
+                      ? "bg-primary text-primary-foreground"
+                      : "text-muted-foreground hover:text-foreground",
+                  )}
                 >
                   {t.label}
-              </ChipLink>
+                </Link>
               </li>
             ))}
           </ul>
           {genres.length > 0 ? (
-          <ul
-            aria-label={messages.browse.genre}
-            className="flex flex-wrap gap-2"
-          >
+            <FilterRow label={messages.browse.genre}>
               <li>
                 <ChipLink
@@ -78,9 +86,9 @@ export default async function BrowsePage({
                 </li>
               ))}
-          </ul>
+            </FilterRow>
           ) : null}
         </nav>
 
-      <div className="mt-8">
+        <div className="mt-5">
           <TitleGrid
             items={page.items}
@@ -94,4 +102,5 @@ export default async function BrowsePage({
         </div>
       </div>
+    </PageIn>
   );
 }
--- a/src/app/(site)/search/loading.tsx
+++ b/src/app/(site)/search/loading.tsx
@@ -1,5 +1,11 @@
 import { GridSkeleton } from "@/components/grid-skeleton";
+import { Skeleton } from "@/components/ui/skeleton";
+import { messages } from "@/messages/en";
 
 export default function Loading() {
-  return <GridSkeleton />;
+  return (
+    <GridSkeleton heading={messages.search.title}>
+      <Skeleton className="mt-5 h-11 max-w-xl" />
+    </GridSkeleton>
+  );
 }
--- a/src/app/(site)/search/page.tsx
+++ b/src/app/(site)/search/page.tsx
@@ -1,3 +1,4 @@
 import { EmptyState } from "@/components/empty-state";
+import { PageIn } from "@/components/page-motion";
 import { SearchForm } from "@/components/search-form";
 import { TitleGrid } from "@/components/title-grid";
@@ -27,9 +28,10 @@ export default async function SearchPage({
 
   return (
-    <div className="mx-auto max-w-6xl px-4 pt-8 md:px-8">
-      <h1 className="font-heading text-3xl font-bold">
+    <PageIn>
+      <div className="mx-auto max-w-6xl px-4 pt-6 md:px-8 md:pt-8">
+        <h1 className="font-heading text-4xl font-bold">
           {messages.search.title}
         </h1>
-      <div className="mt-6 max-w-xl">
+        <div className="mt-5 max-w-xl">
           <SearchForm defaultValue={q} />
         </div>
@@ -48,4 +50,5 @@ export default async function SearchPage({
         </div>
       </div>
+    </PageIn>
   );
 }
--- a/src/app/(site)/videos/loading.tsx
+++ b/src/app/(site)/videos/loading.tsx
@@ -1,5 +1,13 @@
-import { GridSkeleton } from "@/components/grid-skeleton";
+import { FilterRowSkeleton, GridSkeleton } from "@/components/grid-skeleton";
+import { messages } from "@/messages/en";
 
 export default function Loading() {
-  return <GridSkeleton />;
+  return (
+    <GridSkeleton heading={messages.nav.videos}>
+      <div className="mt-4 grid grid-cols-1 gap-2">
+        <FilterRowSkeleton />
+        <FilterRowSkeleton />
+      </div>
+    </GridSkeleton>
+  );
 }
--- a/src/app/(site)/videos/page.tsx
+++ b/src/app/(site)/videos/page.tsx
@@ -1,3 +1,5 @@
 import { ChipLink } from "@/components/chip-link";
+import { FilterRow } from "@/components/filter-row";
+import { PageIn } from "@/components/page-motion";
 import { TitleGrid } from "@/components/title-grid";
 import { listTitlesInput } from "@/lib/catalog-schemas";
@@ -40,13 +42,19 @@ export default async function VideosPage({
 
   return (
-    <div className="mx-auto max-w-6xl px-4 pt-8 md:px-8">
-      <h1 className="font-heading text-3xl font-bold">{messages.nav.videos}</h1>
+    <PageIn>
+      <div className="mx-auto max-w-6xl px-4 pt-6 md:px-8 md:pt-8">
+        <h1 className="font-heading text-4xl font-bold">
+          {messages.nav.videos}
+        </h1>
 
-      <div className="mt-6 flex flex-col gap-3">
+        <div className="mt-4 grid grid-cols-1 gap-2">
           {categories.length > 0 ? (
             <nav aria-label={messages.watch.category}>
-            <ul className="flex flex-wrap gap-2">
+              <FilterRow>
                 <li>
-                <ChipLink href={routes.videos} active={category === undefined}>
+                  <ChipLink
+                    href={routes.videos}
+                    active={category === undefined}
+                  >
                     {messages.browse.typeAll}
                   </ChipLink>
@@ -62,10 +70,10 @@ export default async function VideosPage({
                   </li>
                 ))}
-            </ul>
+              </FilterRow>
             </nav>
           ) : null}
           {tags.length > 0 ? (
             <nav aria-label={messages.watch.tags}>
-            <ul className="flex flex-wrap gap-2">
+              <FilterRow>
                 {tags.map((t) => (
                   <li key={t.slug}>
@@ -82,10 +90,10 @@ export default async function VideosPage({
                   </li>
                 ))}
-            </ul>
+              </FilterRow>
             </nav>
           ) : null}
         </div>
 
-      <div className="mt-8">
+        <div className="mt-5">
           <TitleGrid
             items={page.items}
@@ -103,4 +111,5 @@ export default async function VideosPage({
         </div>
       </div>
+    </PageIn>
   );
 }
--- a/src/components/grid-skeleton.tsx
+++ b/src/components/grid-skeleton.tsx
@@ -1,3 +1,4 @@
 import { FrameCardSkeleton } from "@/components/card-skeletons";
+import { SkeletonOut } from "@/components/page-motion";
 import { GRID_CLASS } from "@/components/title-grid";
 import { Skeleton } from "@/components/ui/skeleton";
@@ -6,14 +7,31 @@ import { messages } from "@/messages/en";
 const SKELETON_CARDS = 12;
 
-/** Loading state for list pages: a heading bar and a grid like TitleGrid's. */
-export function GridSkeleton() {
+/** As tall as one FilterRow. */
+export function FilterRowSkeleton() {
+  return <Skeleton className="my-1 h-9 rounded-full" />;
+}
+
+/**
+ * Loading state for list pages: the real heading, boxes for the filters and a
+ * grid like TitleGrid's, so nothing jumps when the page arrives.
+ */
+export function GridSkeleton({
+  heading,
+  children,
+}: {
+  heading: string;
+  /** Boxes as tall as the filters or the search field. */
+  children: React.ReactNode;
+}) {
   return (
+    <SkeletonOut>
       <div
         role="status"
         aria-label={messages.a11y.loading}
-      className="mx-auto max-w-6xl px-4 pt-8 md:px-8"
+        className="mx-auto max-w-6xl px-4 pt-6 md:px-8 md:pt-8"
       >
-      <Skeleton className="h-9 w-48 motion-reduce:animate-none" />
-      <div className={`mt-8 ${GRID_CLASS.frame}`}>
+        <p className="font-heading text-4xl font-bold">{heading}</p>
+        {children}
+        <div className={`mt-5 ${GRID_CLASS.frame}`}>
           {Array.from({ length: SKELETON_CARDS }, (_, i) => (
             <FrameCardSkeleton key={i} />
@@ -21,4 +39,5 @@ export function GridSkeleton() {
         </div>
       </div>
+    </SkeletonOut>
   );
 }
--- a/src/components/search-form.tsx
+++ b/src/components/search-form.tsx
@@ -23,9 +23,9 @@ export function SearchForm({ defaultValue }: { defaultValue: string }) {
         maxLength={SEARCH_MAX_LENGTH}
         placeholder={messages.search.label}
-        className="h-11 min-w-0 flex-1 rounded-md border border-border bg-card px-3 text-base text-foreground focus-visible:outline-2 focus-visible:outline-ring"
+        className="h-11 min-w-0 flex-1 rounded-md border border-border bg-card px-3 text-base text-foreground transition-[border-color,box-shadow] duration-200 focus-visible:border-primary focus-visible:ring-4 focus-visible:ring-primary/20 focus-visible:outline-none motion-reduce:transition-none"
       />
       <button
         type="submit"
-        className="inline-flex h-11 items-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground"
+        className="press inline-flex h-11 items-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground"
       >
         <Search className="size-4" aria-hidden="true" />
```

- [x] **Step 5: Run the tests**

Run: `pnpm e2e e2e/motion.spec.ts e2e/catalog.spec.ts e2e/albums.spec.ts --project=w360 --project=w768 --project=w1280 --workers=2`
Expected: all pass.

- [x] **Step 6: Commit**

```bash
git add src e2e/motion.spec.ts
git commit -m "feat(lists): filters on one line and skeletons shaped like the page"
```

### Task 4: The page of a comic

**Files:**
- Modify: `src/app/(site)/titles/[slug]/page.tsx`, `src/app/(site)/titles/[slug]/loading.tsx`, `src/components/chapter-list.tsx`, `src/messages/en.ts`
- Test: `e2e/motion.spec.ts`

**Interfaces:**
- Consumes: `cover-land`, `reveal-items`, `press`, `TitleBackdrop`; from `@/lib/reading-progress`: `readProgressRaw(account)`, `parseProgress(raw)`, `subscribeProgress`, `chapterPercent(entry)`.
- Produces: `ChapterList({ account, slug, chapters })`. `account` comes from `progressAccount(user)`.

- [x] **Step 1: Write the failing test**

```ts
test("the chapter where reading stopped is marked", async ({ page }) => {
  await page.addInitScript(() =>
    localStorage.setItem(
      "os.progress.v1",
      JSON.stringify({
        "lantern-street": {
          titleName: "Lantern Street",
          type: "COMIC",
          chapterNumber: 2.5,
          page: 4,
          pageCount: 8,
          updatedAt: Date.now(),
        },
      }),
    ),
  );
  await open(page, COMIC);
  const tiles = page
    .getByRole("list", { name: messages.titleDetail.chapters })
    .getByRole("listitem");
  const tick = page.getByRole("img", {
    name: messages.titleDetail.chapterPassed,
  });
  const current = tiles.nth(2);
  await expect(current).toContainText(`${messages.card.page} 4`);
  await expect(current.getByRole("progressbar")).toHaveAttribute("value", "50");
  await expect(current.getByRole("link")).toHaveAttribute(
    "href",
    `${COMIC}/chapters/2.5#page-4`,
  );
  // Chapters 1 and 2 come before it; 2.5 itself and later ones have no tick.
  await expect(tiles.filter({ has: tick })).toHaveCount(2);
  await expect(tiles.nth(3).getByRole("link")).toHaveAttribute(
    "href",
    `${COMIC}/chapters/3`,
  );
});
```

- [x] **Step 2: Run it**

Run: `pnpm e2e e2e/motion.spec.ts --project=w360 --workers=2`
Expected: the new test fails: the third tile does not contain "Page 4".

- [x] **Step 3: Change the page and the list.** The large number is drawn by CSS from `data-number`, so the text of the link stays "Chapter 3".

```diff
--- a/src/app/(site)/titles/[slug]/loading.tsx
+++ b/src/app/(site)/titles/[slug]/loading.tsx
@@ -1,2 +1,3 @@
+import { SkeletonOut } from "@/components/page-motion";
 import { Skeleton } from "@/components/ui/skeleton";
 import { messages } from "@/messages/en";
@@ -5,18 +6,22 @@ import { messages } from "@/messages/en";
 export default function Loading() {
   return (
+    <SkeletonOut>
       <div
         role="status"
         aria-label={messages.a11y.loading}
-      className="mx-auto max-w-6xl px-4 pt-8 md:px-8 md:pt-14"
+        className="mx-auto grid max-w-6xl grid-cols-[auto_1fr] gap-x-5 gap-y-6 px-4 pt-6 sm:grid-rows-[1fr_auto] sm:gap-x-8 md:gap-x-12 md:px-8 md:pt-12"
       >
-      <div className="flex flex-col gap-6 sm:flex-row sm:items-end md:gap-10">
-        <Skeleton className="aspect-[2/3] w-40 rounded-lg motion-reduce:animate-none sm:w-48 md:w-64" />
-        <div className="flex-1">
-          <Skeleton className="h-10 w-3/4 motion-reduce:animate-none" />
-          <Skeleton className="mt-4 h-6 w-40 motion-reduce:animate-none" />
-          <Skeleton className="mt-4 h-16 w-full max-w-prose motion-reduce:animate-none" />
+        <Skeleton className="aspect-[2/3] w-44 rounded-xl sm:row-span-2 sm:w-52 md:w-72" />
+        <div className="self-end">
+          <Skeleton className="h-14 w-16" />
+          <Skeleton className="mt-3 h-5 w-28" />
         </div>
+        <div className="col-span-2 sm:col-span-1">
+          <Skeleton className="h-20 w-4/5" />
+          <Skeleton className="mt-4 h-14 w-full max-w-prose" />
+          <Skeleton className="mt-6 h-12 w-full rounded-full sm:w-56" />
         </div>
       </div>
+    </SkeletonOut>
   );
 }
--- a/src/app/(site)/titles/[slug]/page.tsx
+++ b/src/app/(site)/titles/[slug]/page.tsx
@@ -4,4 +4,5 @@ import { AlbumDetails } from "@/components/album-details";
 import { ChapterList } from "@/components/chapter-list";
 import { FreshBadge } from "@/components/fresh-badge";
+import { PageIn } from "@/components/page-motion";
 import { ResumeButton } from "@/components/resume-button";
 import { TitleBackdrop } from "@/components/title-backdrop";
@@ -9,5 +10,4 @@ import { TitleCover } from "@/components/title-cover";
 import { VideoDetails } from "@/components/video-details";
 import { Badge } from "@/components/ui/badge";
-import { countLabel } from "@/lib/count-label";
 import { progressAccount } from "@/lib/reading-progress";
 import { routes } from "@/lib/routes";
@@ -49,9 +49,11 @@ export default async function TitlePage({
 
   return (
+    <PageIn>
       <article>
         <header className="relative isolate">
           <TitleBackdrop title={title} />
-        <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 pt-8 pb-10 sm:flex-row sm:items-end md:gap-10 md:px-8 md:pt-14">
-          <div className="w-40 shrink-0 overflow-hidden rounded-lg shadow-2xl ring-1 shadow-black/60 ring-white/10 sm:w-48 md:w-64">
+          {/* On a phone the facts stand beside the cover and the name below it. */}
+          <div className="mx-auto grid max-w-6xl grid-cols-[auto_1fr] gap-x-5 gap-y-6 px-4 pt-6 pb-8 sm:grid-rows-[1fr_auto] sm:gap-x-8 md:gap-x-12 md:px-8 md:pt-12 md:pb-12">
+            <div className="cover-land relative w-44 shrink-0 self-end overflow-hidden rounded-xl shadow-2xl ring-1 shadow-black/70 ring-white/15 sm:row-span-2 sm:w-52 md:w-72">
               <div className="aspect-[2/3]">
                 <TitleCover title={title} ratio="2:3" priority />
@@ -59,10 +61,15 @@ export default async function TitlePage({
             </div>
 
-          <div className="min-w-0 max-w-2xl">
-            <h1 className="font-heading text-4xl leading-[1.05] font-bold text-balance break-words md:text-5xl">
-              {title.name}
-            </h1>
-            <div className="mt-4 flex flex-wrap items-center gap-2">
+            <div className="flex min-w-0 flex-col items-start gap-3 self-end">
               <FreshBadge fresh={title.fresh} />
+              <p className="font-heading leading-none">
+                <span className="text-6xl font-bold lining-nums sm:text-4xl">
+                  {title.chapters.length}
+                </span>{" "}
+                <span className="block pt-1.5 font-sans text-sm sm:inline sm:pt-0">
+                  {messages.titleDetail.chapters.toLowerCase()}
+                </span>
+              </p>
+              <div className="flex flex-wrap gap-1.5">
                 {title.ageRating ? (
                   <Badge variant="outline">
@@ -71,18 +78,27 @@ export default async function TitlePage({
                 ) : null}
                 {title.genres.map((genre) => (
-                <Badge key={genre} variant="secondary">
+                  <Badge
+                    key={genre}
+                    className="bg-foreground/15 text-foreground"
+                  >
                     {genre}
                   </Badge>
                 ))}
               </div>
+            </div>
+
+            <div className="col-span-2 min-w-0 max-w-2xl sm:col-span-1">
+              <h1 className="font-heading text-4xl leading-[1.05] font-bold text-balance break-words md:text-6xl">
+                {title.name}
+              </h1>
               <p className="mt-4 max-w-prose text-base leading-relaxed text-foreground/85">
                 {title.description}
               </p>
               {title.rightsNote ? (
-              <p className="mt-3 text-sm text-muted-foreground">
+                <p className="mt-2 text-sm text-muted-foreground">
                   {messages.titleDetail.rights}: {title.rightsNote}
                 </p>
               ) : null}
-            <div className="mt-6">
+              <div className="mt-6 [&>a]:h-12 [&>a]:w-full [&>a]:rounded-full sm:[&>a]:w-auto sm:[&>a]:px-8">
                 <ResumeButton
                   account={account}
@@ -95,16 +111,16 @@ export default async function TitlePage({
         </header>
 
-      <section className="mx-auto mt-6 max-w-6xl px-4 md:px-8">
-        <div className="mb-4 flex items-baseline gap-3">
-          <h2 className="font-heading text-2xl font-semibold">
+        <section className="mx-auto mt-4 max-w-6xl px-4 md:px-8">
+          <h2 className="mb-4 font-heading text-2xl font-semibold md:text-3xl">
             {messages.titleDetail.chapters}
           </h2>
-          <span className="text-sm text-muted-foreground">
-            {countLabel(title.chapters.length, messages.title.chapterCount)}
-          </span>
-        </div>
-        <ChapterList slug={title.slug} chapters={title.chapters} />
+          <ChapterList
+            account={account}
+            slug={title.slug}
+            chapters={title.chapters}
+          />
         </section>
       </article>
+    </PageIn>
   );
 }
--- a/src/components/chapter-list.tsx
+++ b/src/components/chapter-list.tsx
@@ -1,15 +1,42 @@
+"use client";
+
+import { Check } from "lucide-react";
 import Link from "next/link";
+import { useCallback, useMemo, useSyncExternalStore } from "react";
 import { EmptyState } from "@/components/empty-state";
+import {
+  chapterPercent,
+  parseProgress,
+  readProgressRaw,
+  subscribeProgress,
+} from "@/lib/reading-progress";
 import { routes } from "@/lib/routes";
+import { cn } from "@/lib/utils";
 import { messages } from "@/messages/en";
 
-/** Chapter links for a comic. */
+const getServerSnapshot = (): string | null => null;
+
+/** The large number behind the text. CSS draws it, so the link's text is clean. */
+const NUMBER_CLASS =
+  "before:absolute before:-top-2 before:right-2.5 before:-z-10 before:font-heading before:text-7xl before:leading-none before:font-bold before:text-foreground/15 before:lining-nums before:content-[attr(data-number)] hover:before:text-primary/50";
+
+/** Chapter links for a comic, with the place where reading stopped marked. */
 export function ChapterList({
+  account,
   slug,
   chapters,
 }: {
+  /** From `progressAccount()`. */
+  account: string | null;
   slug: string;
   chapters: { number: number; name: string | null }[];
 }) {
+  const raw = useSyncExternalStore(
+    subscribeProgress,
+    useCallback(() => readProgressRaw(account), [account]),
+    getServerSnapshot,
+  );
+  const saved = useMemo(() => parseProgress(raw)[slug], [raw, slug]);
+
   if (chapters.length === 0) {
     return <EmptyState message={messages.titleDetail.noChapters} />;
@@ -18,21 +45,57 @@ export function ChapterList({
     <ol
       aria-label={messages.titleDetail.chapters}
-      className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4"
+      className="reveal-items grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4"
     >
       {chapters.map(({ number, name }) => {
         const label = `${messages.title.chapter} ${number}`;
+        const current = saved?.chapterNumber === number;
+        const passed = saved !== undefined && number < saved.chapterNumber;
+        const percent = current ? chapterPercent(saved) : null;
         return (
           <li key={number}>
             <Link
-              href={routes.chapter(slug, number)}
-              className="flex h-full min-h-14 flex-col justify-center rounded-md border border-border bg-card px-4 py-2 text-sm font-medium hover:border-primary/60 hover:text-primary"
+              data-number={number}
+              href={routes.chapter(
+                slug,
+                number,
+                current ? saved.page : undefined,
+              )}
+              className={cn(
+                "group press relative isolate flex h-24 flex-col justify-end overflow-hidden rounded-lg border border-border bg-card p-3.5 text-sm font-medium hover:border-primary/60",
+                NUMBER_CLASS,
+                current &&
+                  "border-primary/70 bg-primary/10 before:text-primary/45",
+              )}
             >
+              <span className="flex items-center gap-1.5">
+                {passed ? (
+                  <Check
+                    role="img"
+                    aria-label={messages.titleDetail.chapterPassed}
+                    className="size-4 text-primary"
+                  />
+                ) : null}
+                <span className={cn(passed && "text-muted-foreground")}>
                   {label}
-              {/* Some chapters are just named "Chapter 3"; do not say it twice. */}
-              {name && name !== label ? (
-                <span className="truncate text-xs font-normal text-muted-foreground">
+                </span>
+              </span>
+              {current ? (
+                <span className="mt-0.5 text-xs font-normal text-primary">
+                  {messages.card.page} {saved.page}
+                </span>
+              ) : name && name !== label ? (
+                /* Some chapters are just named "Chapter 3"; do not say it twice. */
+                <span className="mt-0.5 truncate text-xs font-normal text-muted-foreground">
                   {name}
                 </span>
               ) : null}
+              {percent !== null ? (
+                <progress
+                  value={percent}
+                  max={100}
+                  aria-label={messages.card.progress}
+                  className="absolute inset-x-0 bottom-0 h-1 w-full appearance-none bg-white/15 [&::-moz-progress-bar]:bg-primary [&::-webkit-progress-bar]:bg-transparent [&::-webkit-progress-value]:bg-primary"
+                />
+              ) : null}
             </Link>
           </li>
--- a/src/messages/en.ts
+++ b/src/messages/en.ts
@@ -56,4 +56,5 @@ export const messages = {
   titleDetail: {
     readFromStart: "Read from the start",
+    chapterPassed: "Before the place where you stopped",
     continueChapter: "Continue chapter",
     chapters: "Chapters",
```

- [x] **Step 4: Run the tests**

Run: `pnpm e2e e2e/motion.spec.ts e2e/title.spec.ts e2e/accounts.spec.ts --project=w360 --project=w768 --project=w1280 --workers=2`
Expected: all pass.

- [x] **Step 5: Commit**

```bash
git add src e2e/motion.spec.ts
git commit -m "feat(comic): a fuller header and chapters that show where you stopped"
```

### Task 5: Videos and albums

**Files:**
- Modify: `src/components/video-details.tsx`, `src/components/album-details.tsx`, `src/components/photo-gallery.tsx`
- Test: `e2e/albums.spec.ts`

**Interfaces:**
- Consumes: `PageIn`, `TitleBackdrop`, `reveal`, `reveal-items`. The player is not touched.

- [x] **Step 1: Let the test of the photo rows measure the finished state.** Photos below the first six rise as they scroll in, so their edges are not final while they do. Only the start of this test changes, not what it expects:

```diff
--- a/e2e/albums.spec.ts
+++ b/e2e/albums.spec.ts
@@ -76,4 +76,6 @@ test("home, browse and search show albums", async ({ page }) => {
 
 test("photos stand in straight rows across the page", async ({ page }) => {
+  // Photos rise as they scroll in; measure where they end up.
+  await page.emulateMedia({ reducedMotion: "reduce" });
   await page.goto(ALBUM);
   await expect(photos(page)).toHaveCount(PHOTO_COUNT);
```

- [x] **Step 2: Change the three components**

```diff
--- a/src/components/album-details.tsx
+++ b/src/components/album-details.tsx
@@ -2,4 +2,5 @@ import Link from "next/link";
 import { DownloadLink } from "@/components/download-link";
 import { FreshBadge } from "@/components/fresh-badge";
+import { PageIn } from "@/components/page-motion";
 import { PhotoGallery } from "@/components/photo-gallery";
 import { SaveViewed } from "@/components/save-viewed";
@@ -24,4 +25,5 @@ export function AlbumDetails({
 }) {
   return (
+    <PageIn>
       <article>
         <header className="relative isolate">
@@ -94,4 +96,5 @@ export function AlbumDetails({
         />
       </article>
+    </PageIn>
   );
 }
--- a/src/components/photo-gallery.tsx
+++ b/src/components/photo-gallery.tsx
@@ -64,5 +64,10 @@ export function PhotoGallery({
           <li
             key={id}
-            className={cn(photoRatioClass(width, height), PHOTO_CLASS)}
+            className={cn(
+              photoRatioClass(width, height),
+              PHOTO_CLASS,
+              // Those on screen first do not wait for an effect.
+              i >= EAGER_PHOTOS && "reveal",
+            )}
           >
             <a
--- a/src/components/video-details.tsx
+++ b/src/components/video-details.tsx
@@ -2,5 +2,7 @@ import Link from "next/link";
 import { FrameCard } from "@/components/frame-card";
 import { FreshBadge } from "@/components/fresh-badge";
+import { PageIn } from "@/components/page-motion";
 import { SaveViewed } from "@/components/save-viewed";
+import { TitleBackdrop } from "@/components/title-backdrop";
 import { Badge } from "@/components/ui/badge";
 import { VideoDownload } from "@/components/video-download";
@@ -30,4 +32,10 @@ export function VideoDetails({
 }) {
   return (
+    <PageIn>
+      <div className="relative isolate">
+        {/* The cover's light behind the player. It ends below it. */}
+        <div className="absolute inset-x-0 top-0 -z-10 h-[26rem] md:h-[36rem]">
+          <TitleBackdrop title={title} />
+        </div>
         <article className="mx-auto grid max-w-6xl gap-10 px-4 pt-6 md:px-8 lg:grid-cols-[minmax(0,1fr)_17rem] lg:gap-8">
           <div className="flex min-w-0 flex-col gap-4">
@@ -76,5 +84,8 @@ export function VideoDetails({
 
             {title.tags.length > 0 ? (
-          <ul aria-label={messages.watch.tags} className="flex flex-wrap gap-2">
+              <ul
+                aria-label={messages.watch.tags}
+                className="flex flex-wrap gap-2"
+              >
                 {title.tags.map((tag) => (
                   <li key={tag.slug}>
@@ -112,5 +123,5 @@ export function VideoDetails({
                 {messages.watch.similar}
               </h2>
-          <ul className="grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 lg:grid-cols-1">
+              <ul className="reveal-items grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 lg:grid-cols-1">
                 {similar.map((video) => (
                   <li key={video.slug} className="min-w-0">
@@ -122,4 +133,6 @@ export function VideoDetails({
           ) : null}
         </article>
+      </div>
+    </PageIn>
   );
 }
```

- [x] **Step 3: Run the tests**

Run: `pnpm e2e e2e/motion.spec.ts e2e/albums.spec.ts e2e/watch.spec.ts --project=w360 --project=w768 --project=w1280 --workers=2`
Expected: all pass.

- [x] **Step 4: Commit**

```bash
git add src e2e/albums.spec.ts
git commit -m "feat(video, album): the light of the cover behind the page"
```

### Task 6: Reader, login and account

**Files:**
- Modify: `src/components/reader/reader.tsx`, `src/app/login/login-backdrop.tsx`, `src/app/(site)/account/page.tsx`
- Test: `e2e/motion.spec.ts`

**Interfaces:**
- Consumes: `read-line`, `wall-drift`, `press`, `PageIn`.

- [x] **Step 1: Write the failing tests**

```ts
test("the end of a chapter names the next one", async ({ page }) => {
  await page.goto(`${COMIC}/chapters/2`);
  await expect(
    page.getByRole("main").getByRole("link", { name: /2\.5/ }),
  ).toHaveAttribute("href", `${COMIC}/chapters/2.5`);
});

test.describe("logged out", () => {
  test.use({ storageState: LOGGED_OUT_STATE });

  test("the wall behind the login form is still with reduced motion", async ({
    page,
  }) => {
    await page.goto("/login");
    await expect(page.getByLabel(messages.auth.email)).toBeVisible();
    expect(await runningAnimations(page)).toContain("wall-drift");
    await page.emulateMedia({ reducedMotion: "reduce" });
    expect(await runningAnimations(page)).toEqual([]);
  });
});
```

- [x] **Step 2: Run them**

Run: `pnpm e2e e2e/motion.spec.ts --project=w360 --workers=2`
Expected: both new tests fail.

- [x] **Step 3: Change the three files.** Nothing moves on the comic pages themselves, and the login form stands still.

```diff
--- a/src/app/(site)/account/page.tsx
+++ b/src/app/(site)/account/page.tsx
@@ -1,4 +1,5 @@
 import { logoutAction } from "@/app/(site)/actions";
 import { ChangePasswordForm } from "@/components/change-password-form";
+import { PageIn } from "@/components/page-motion";
 import { Button } from "@/components/ui/button";
 import { routes } from "@/lib/routes";
@@ -12,9 +13,12 @@ export default async function AccountPage() {
 
   return (
+    <PageIn>
       <div className="mx-auto flex max-w-md flex-col gap-8 px-4 pt-8 md:px-8">
         <div className="flex flex-col gap-2">
-        <h1 className="font-heading text-3xl font-bold">{text.title}</h1>
+          <h1 className="font-heading text-4xl font-bold">{text.title}</h1>
           <p className="mt-2 font-medium break-words">{user.name}</p>
-        <p className="text-sm break-all text-muted-foreground">{user.email}</p>
+          <p className="text-sm break-all text-muted-foreground">
+            {user.email}
+          </p>
         </div>
         {user.shared ? (
@@ -37,4 +41,5 @@ export default async function AccountPage() {
         </form>
       </div>
+    </PageIn>
   );
 }
--- a/src/app/login/login-backdrop.tsx
+++ b/src/app/login/login-backdrop.tsx
@@ -27,5 +27,5 @@ export function LoginBackdrop() {
   return (
     <div aria-hidden="true" className="absolute inset-0 -z-10 overflow-hidden">
-      <div className="absolute top-1/2 left-1/2 grid w-[56rem] -translate-1/2 -rotate-6 grid-cols-6 gap-4 md:w-[100rem]">
+      <div className="wall-drift absolute top-1/2 left-1/2 grid w-[56rem] -translate-1/2 -rotate-6 grid-cols-6 gap-4 md:w-[100rem]">
         {POSTERS.map((name) => (
           <div
--- a/src/components/reader/reader.tsx
+++ b/src/components/reader/reader.tsx
@@ -299,4 +299,8 @@ export function Reader({
           )}
         </div>
+        <span
+          aria-hidden="true"
+          className="read-line absolute inset-x-0 -bottom-px h-0.5 bg-primary"
+        />
       </header>
 
@@ -325,6 +329,20 @@ export function Reader({
           <p className="font-heading text-xl">{messages.reader.endOfChapter}</p>
           {preview ? null : nextHref ? (
-            <Link href={nextHref} className={buttonVariants({ size: "lg" })}>
+            <Link
+              href={nextHref}
+              className="group press flex w-full max-w-sm items-center justify-between gap-4 rounded-xl border border-border bg-card p-5 text-left hover:border-primary/60"
+            >
+              <span>
+                <span className="block text-sm text-muted-foreground">
                   {messages.reader.nextChapter}
+                </span>
+                <span className="mt-1 block font-heading text-2xl font-semibold">
+                  {messages.title.chapter} {nextNumber}
+                </span>
+              </span>
+              <ChevronRight
+                className="size-6 text-primary transition-transform group-hover:translate-x-1 motion-reduce:transition-none"
+                aria-hidden="true"
+              />
             </Link>
           ) : (
```

- [x] **Step 4: Run the tests**

Run: `pnpm e2e e2e/motion.spec.ts e2e/reader.spec.ts e2e/auth.spec.ts --project=w360 --project=w768 --project=w1280 --workers=2`
Expected: all pass.

- [x] **Step 5: Commit**

```bash
git add src e2e/motion.spec.ts
git commit -m "feat(reader, login): a progress line, the next chapter and a slow wall"
```

### Task 7: Look at every page

**Files:**
- Create: `scripts/draw-covers.ts`, `scripts/check-look.ts`

**Interfaces:**
- Consumes: the accounts that `e2e/prepare-database.ts` writes.
- Produces: `pnpm exec tsx scripts/draw-covers.ts` and `pnpm exec tsx scripts/check-look.ts <address> <folder>`.

- [x] **Step 1: Take the cover script from the preview.** It draws original pictures for the sample titles and refuses a database whose name does not end in `_test`. The branch `preview-lively-cinema` exists only on the owner's computer; keep it until this phase is done.

```bash
git show 066b184:prisma/preview-art.ts > scripts/draw-covers.ts
```

- [x] **Step 2: Create** `scripts/check-look.ts`

```ts
/**
 * Looks at the site the way a test cannot: pictures of every page at three
 * widths, the contrast of text over a white cover, and how evenly the pages
 * scroll on a slow processor. Needs a running development server with drawn
 * covers (`scripts/draw-covers.ts`) and the accounts of `e2e/prepare-database.ts`.
 *
 *   pnpm exec tsx scripts/check-look.ts http://localhost:3300 <folder>
 */
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { chromium, type Browser, type Page } from "@playwright/test";
import sharp from "sharp";
import { readE2eAccounts } from "../e2e/support/accounts";
import { messages } from "../src/messages/en";

const WIDTHS = [
  { name: "360", width: 360, height: 780 },
  { name: "768", width: 768, height: 1024 },
  { name: "1280", width: 1280, height: 800 },
];
const PAGES = {
  home: "/",
  browse: "/browse",
  videos: "/videos",
  albums: "/albums",
  search: "/search?q=lantern",
  comic: "/titles/the-last-lighthouse-keeper",
  video: "/titles/behind-the-pages",
  album: "/titles/harbor-at-first-light",
  reader: "/titles/lantern-street/chapters/2",
  account: "/account",
} as const;
const TOP_BAR = ".site-header :is(nav a, a:first-child)";
/** Pages with text on a cover or on its light, and that text. */
const ON_COVER = [
  ["home", `.hero-slide :is(h1, h2, p), [data-card] p, ${TOP_BAR}`],
  ["comic", `article header :is(h1, p, p > span), ${TOP_BAR}`],
  ["album", `article header :is(h1, p), ${TOP_BAR}`],
  ["video", TOP_BAR],
] as const;
const MIN_CONTRAST = 4.5;
const SETTLE_MS = 1500;
const SLOWDOWN = 4;
const SCROLL_STEP_PX = 14;
const SCROLL_TO_PX = 1400;

const [base = "http://localhost:3300", out = "look"] = process.argv.slice(2);

async function signIn(browser: Browser) {
  const { email, password } = readE2eAccounts().reader;
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(`${base}/login`, { waitUntil: "networkidle" });
  await page.getByLabel(messages.auth.email).fill(email);
  await page.getByLabel(messages.auth.password, { exact: true }).fill(password);
  await page.getByRole("button", { name: messages.auth.submit }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"));
  const state = await context.storageState();
  await context.close();
  return state;
}

/** WCAG relative luminance of an sRGB colour, 0 to 1. */
function luminance([r, g, b]: number[]): number {
  const part = (value: number) => {
    const v = value / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * part(r!) + 0.7152 * part(g!) + 0.0722 * part(b!);
}

/** The text with the lowest contrast against what is really behind it. */
async function lowestContrast(page: Page, selector: string) {
  const texts = await page.locator(selector).evaluateAll((elements) => {
    const canvas = document.createElement("canvas").getContext("2d", {
      willReadFrequently: true,
    })!;
    return elements.flatMap((element) => {
      const range = document.createRange();
      range.selectNodeContents(element);
      const { x, y, width, height } = range.getBoundingClientRect();
      const middle = document.elementFromPoint(x + width / 2, y + height / 2);
      // Off the screen, or under the bottom bar.
      if (y < 0 || y + height > innerHeight || !element.contains(middle)) {
        return [];
      }
      canvas.clearRect(0, 0, 1, 1);
      canvas.fillStyle = getComputedStyle(element).color;
      canvas.fillRect(0, 0, 1, 1);
      const color = [...canvas.getImageData(0, 0, 1, 1).data];
      const text = element.textContent!.trim().slice(0, 40);
      return [{ x, y, width, height, color, text }];
    });
  });
  // The same picture without its text.
  const style = await page.addStyleTag({
    content: "* { color: transparent !important } svg { opacity: 0 }",
  });
  const picture = sharp(await page.screenshot());
  await style.evaluate((element) => (element as Element).remove());
  const ratios = await Promise.all(
    texts.map(async ({ x, y, width, height, color, text }) => {
      const { data, info } = await picture
        .clone()
        .extract({
          left: Math.floor(x),
          top: Math.floor(y),
          width: Math.max(1, Math.floor(width)),
          height: Math.max(1, Math.floor(height)),
        })
        .removeAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });
      let lightest = [0, 0, 0];
      for (let i = 0; i < data.length; i += info.channels) {
        const pixel = [data[i]!, data[i + 1]!, data[i + 2]!];
        if (luminance(pixel) > luminance(lightest)) lightest = pixel;
      }
      const alpha = color[3]! / 255;
      const seen = lightest.map((v, i) => color[i]! * alpha + v * (1 - alpha));
      const ratio = (luminance(seen) + 0.05) / (luminance(lightest) + 0.05);
      return { text, ratio };
    }),
  );
  return ratios.sort((a, b) => a.ratio - b.ratio)[0];
}

async function main() {
  mkdirSync(out, { recursive: true });
  const browser = await chromium.launch();
  const storageState = await signIn(browser);
  const white = await sharp({
    create: { width: 60, height: 90, channels: 3, background: "#fff" },
  })
    .webp()
    .toBuffer();

  let enough = true;
  await Promise.all(
    WIDTHS.map(async ({ name, width, height }) => {
      const context = await browser.newContext({
        storageState,
        viewport: { width, height },
      });
      const page = await context.newPage();
      for (const [key, path] of Object.entries(PAGES)) {
        await page.goto(base + path);
        await page.waitForTimeout(SETTLE_MS);
        await page.screenshot({ path: join(out, `${key}-${name}.png`) });
      }
      await page.route("**/covers/**", (route) =>
        route.fulfill({ contentType: "image/webp", body: white }),
      );
      for (const [key, selector] of ON_COVER) {
        await page.goto(base + PAGES[key]);
        await page.waitForTimeout(SETTLE_MS);
        await page.screenshot({ path: join(out, `white-${key}-${name}.png`) });
        const lowest = await lowestContrast(page, selector);
        if (!lowest) throw new Error(`No text found on ${key} at ${name}`);
        enough &&= lowest.ratio >= MIN_CONTRAST;
        console.log(
          `${key} ${name}: ${lowest.ratio.toFixed(1)} : 1 on a white cover, "${lowest.text}"`,
        );
      }
      await context.close();
    }),
  );
  console.log(enough ? "Contrast: enough" : `Contrast: below ${MIN_CONTRAST}`);

  // Alone, so that nothing else slows the browser down.
  const context = await browser.newContext({
    storageState,
    viewport: { width: 390, height: 780 },
    isMobile: true,
    hasTouch: true,
  });
  const page = await context.newPage();
  // tsx wraps named functions in a helper that the page does not have.
  await page.addInitScript("globalThis.__name = (value) => value");
  const session = await context.newCDPSession(page);
  for (const key of ["home", "browse", "comic"] as const) {
    await session.send("Emulation.setCPUThrottlingRate", { rate: 1 });
    await page.goto(base + PAGES[key]);
    await page.waitForTimeout(SETTLE_MS);
    await session.send("Emulation.setCPUThrottlingRate", { rate: SLOWDOWN });
    const frames = await page.evaluate(
      ([step, end]) =>
        new Promise<number[]>((done) => {
          const times: number[] = [];
          let last = performance.now();
          let y = 0;
          const next = (now: number) => {
            times.push(now - last);
            last = now;
            y += step!;
            scrollTo({ top: y, behavior: "instant" });
            if (y < end!) requestAnimationFrame(next);
            // The first frames still belong to the page load.
            else done(times.slice(2).sort((a, b) => a - b));
          };
          requestAnimationFrame(next);
        }),
      [SCROLL_STEP_PX, SCROLL_TO_PX],
    );
    const at = (part: number) => frames[Math.floor(frames.length * part)]!;
    console.log(
      `${key}: half of the frames within ${at(0.5).toFixed(1)} ms, 95% within ${at(0.95).toFixed(1)} ms, longest ${frames.at(-1)!.toFixed(1)} ms`,
    );
  }
  await browser.close();
  if (!enough) process.exitCode = 1;
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
```

- [x] **Step 3: Start a server with drawn covers.** Port 3300, for this computer only:

```bash
pnpm exec tsx e2e/prepare-database.ts && pnpm exec tsx scripts/draw-covers.ts
APP_ORIGIN=http://localhost:3300 NEXT_PUBLIC_CDN_URL=http://localhost:3300/dev-storage/public \
  NEXT_DIST_DIR=.next-e2e pnpm exec next dev -p 3300 -H localhost
```

- [x] **Step 4: Run the script** in a second terminal, with nothing else running

Run: `pnpm exec tsx scripts/check-look.ts http://localhost:3300 look`
Expected, as measured on the draft (frame times differ a little each time):

```text
home 360: 5.3 : 1 on a white cover, "Own Space"
home 1280: 6.1 : 1 on a white cover, "Comic"
home 768: 7.2 : 1 on a white cover, "Comic"
comic 360: 5.4 : 1 on a white cover, "12 chapters"
comic 1280: 5.7 : 1 on a white cover, "12 chapters"
comic 768: 4.8 : 1 on a white cover, "12 chapters"
album 360: 7.3 : 1 on a white cover, "Rights: Original work by Own Space (samp"
album 1280: 7.0 : 1 on a white cover, "Rights: Original work by Own Space (samp"
album 768: 7.2 : 1 on a white cover, "Rights: Original work by Own Space (samp"
video 360: 9.9 : 1 on a white cover, "Own Space"
video 1280: 6.3 : 1 on a white cover, "Home"
video 768: 6.3 : 1 on a white cover, "Home"
Contrast: enough
home: half of the frames within 16.7 ms, 95% within 16.8 ms, longest 16.8 ms
browse: half of the frames within 16.7 ms, 95% within 16.7 ms, longest 16.8 ms
comic: half of the frames within 16.7 ms, 95% within 16.7 ms, longest 16.8 ms
```

The design asks for at least 4.5 : 1, and for 95% of the frames within 20 ms. If a number is worse, find out why before going on. The slow zoom and `shelf` are the first effects to drop.

- [x] **Step 5: Look at each picture** in `look/` at 360, 768 and 1280 px: nothing cut off, no hole in the layout, text readable, skeletons as tall as their page. Then delete the folder; it is not committed.

- [x] **Step 6: Commit**

```bash
git add scripts
git commit -m "chore: draw sample covers, and check contrast and scrolling"
```

### Task 8: The whole suite, the plan and the owner's phone

**Files:**
- Modify: `PLAN.md`, `docs/superpowers/specs/2026-12-29-lively-cinema-design.md`, this file

- [x] **Step 1: Run everything.** Stop the server of Task 7 first. Check free memory and disk space before the browser tests.

```bash
pnpm check
pnpm test:db
caffeinate -d -i pnpm e2e --workers=2
pnpm build
```

Expected: all pass. A test that needed its second try is reported as "flaky": find out why. `pnpm build` needs the dummy variables of the `Dockerfile` when `.env` has none.

- [x] **Step 2: Change `PLAN.md`.** In section 4:

```diff
-Mood: a dark cinema with bright cover art. The covers bring the color and the interface stays quiet.
+Mood: a dark cinema with bright cover art. The covers bring the color, and the page moves with the reader's finger (see `docs/superpowers/specs/2026-12-29-lively-cinema-design.md`).
```

```diff
-- Motion is short and has a purpose. Respect `prefers-reduced-motion`.
+- Motion lives in one part of `src/app/globals.css` and follows the rules in section 4 of that design. With `prefers-reduced-motion` nothing moves.
```

After phase 17, with the real numbers of Step 1 and Task 7 in the notes:

```markdown
### Phase 18: Lively cinema
Design: `docs/superpowers/specs/2026-12-29-lively-cinema-design.md`.
Plan: `docs/superpowers/plans/2026-12-29-phase-18-lively-cinema.md`.

- [x] Shared motion, a clear top bar and a sliding tab marker
- [x] Home, lists, comic, video, album, reader and login
- [x] Tests for reduced motion, sideways scroll and the marked chapter
- [x] Contrast on a white cover and frame times on a slow processor
- [ ] Owner: try home, Browse and a comic on your own phone before the release
- [ ] Owner: allow the push to `main`, which updates the live site

Notes:
- No new dependency, no migration and no new environment variable.
- `scripts/check-look.ts` takes pictures of every page and measures contrast and scrolling. It is not part of CI, where the machines differ too much.
```

- [x] **Step 3: Commit**

```bash
git add PLAN.md docs
git commit -m "docs: record phase 18"
```

- [x] **Step 4: Bring the work to the phase branch**, from the main checkout, which has it open:

```bash
git merge --ff-only phase-18-build
```

- [x] **Step 5: Let the owner try it on a phone.** Ask first: this opens the server to the home network, with sample data only.

```bash
IP=$(ipconfig getifaddr en0)
APP_ORIGIN=http://$IP:3300 NEXT_PUBLIC_CDN_URL=http://$IP:3300/dev-storage/public \
  NEXT_DIST_DIR=.next-e2e pnpm exec next dev -p 3300 -H "$IP"
```

The phone must be on the same Wi-Fi. Give the owner the address and the sample login in the chat, never in a file of the repository. Stop the server right after the check.

- [x] **Step 6: Stop here.** Report the results, and ask whether to merge into `main` and push. That push updates the live site.

