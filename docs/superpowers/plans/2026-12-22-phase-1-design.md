# Phase 1: Design (A "Rạp chiếu") Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Load the frontend-design skill before Task 2.

**Goal:** Turn the owner's chosen design A ("Rạp chiếu") into design tokens, shared components and a home page with placeholder data that looks right at 360, 768 and 1280 px with visible keyboard focus.

**Architecture:** Tokens live in `src/app/globals.css` as a Tailwind v4 `@theme`. shadcn/ui is initialised and mapped onto those tokens. Components are server components in `src/components/`; only the mobile navigation's active-state logic needs the client. Placeholder data and covers are original and generated (SVG), behind the same shapes later phases will fill from the database. Visual checks use Playwright against the dev server.

**Tech Stack:** Next.js 16.5.3 (App Router, cacheComponents on), Tailwind CSS 4, shadcn/ui, lucide-react, next/font (Playfair Display, Be Vietnam Pro), Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-22-comic-video-site-design.md` (section 7 Phase 1) and `PLAN.md` section 4 "UI direction".

## Global Constraints

- Owner chose design A from text sketches on 2026-12-22, so design B is not built. In `PLAN.md`, the "build two designs" and "I choose one" tasks are ticked with a note.
- Design A: full-bleed featured hero (blurred cover behind, large title, meta line, "Đọc ngay" button), then horizontally scrolling rows. Display font Playfair Display, body font Be Vietnam Pro, both with the `vietnamese` subset. One accent: amber.
- Dark background, one accent, text contrast WCAG AA (4.5:1 body, 3:1 large text and UI).
- Covers 2:3, video thumbnails 16:9. Every motion respects `prefers-reduced-motion`.
- All UI text is Vietnamese and lives only in `src/messages/vi.ts`. `<html lang="vi">`.
- No inline `style` attributes. Tailwind classes; SVG presentation attributes are allowed for generated covers.
- No emoji as icons (use lucide-react). No purple gradients, no glass cards, not the same rounded card for every section.
- Placeholder content is original; no real characters, logos or cover art.
- Routes are built only from `src/lib/routes.ts`; link targets may 404 until later phases.
- New dependencies, each with its reason in the commit: shadcn/ui setup (`class-variance-authority`, `clsx`, `tailwind-merge`, `tw-animate-css` as its CLI installs them), `lucide-react` (icons), `@playwright/test` (visual and keyboard checks).
- Node 26.15.1, pnpm 12.30.1. `pnpm check` must stay green. E2E runs with `pnpm e2e` and is not part of `pnpm check` yet (CI browser install is Phase 6).

## Review Focus

1. A long Vietnamese title (for example "Truyện Đặc Sắc Hữu Nghị và Những Người Bạn Phương Xa") must not break a card or the hero: card titles clamp to 2 lines, the hero title wraps without overflowing at 360 px. Test in Task 4.
2. The page must not scroll sideways at 360 px; only rows scroll horizontally. Test in Task 4.
3. Tabbing into a horizontal row must show the focus ring on the focused card and scroll it into view. Test in Task 4.
4. "Đọc tiếp" with no history must not show an empty strip: the row is hidden. A primary row with no items shows the empty-state message. Test in Task 3 (unit) and Task 4.
5. With `prefers-reduced-motion: reduce`, hover and entrance transitions are off. Test in Task 4.

---

### Task 1: Tokens, fonts, messages and shadcn setup

**Files:**
- Modify: `src/app/globals.css`, `src/app/layout.tsx`
- Create: `src/messages/vi.ts`, `src/lib/routes.ts`, `src/lib/utils.ts` (by shadcn), `components.json` (by shadcn), `src/components/ui/badge.tsx`, `src/components/ui/skeleton.tsx` (by shadcn), `src/lib/routes.test.ts`
- Delete: `public/file.svg`, `public/globe.svg`, `public/next.svg`, `public/vercel.svg`, `public/window.svg`, Geist font setup

**Interfaces:**
- Produces tokens (Tailwind utilities via `@theme`): colors `bg` `#0B0B0F`, `surface` `#15151C`, `surface-2` `#1E1E27`, `line` `#2A2A35`, `text` `#F2EFE8`, `muted` `#A3A0AB`, `accent` `#F5B544`, `accent-ink` `#1A1305`; radius `sm` 4px, `md` 8px; fonts `font-display` (Playfair Display), `font-sans` (Be Vietnam Pro). shadcn variables (`--background`, `--foreground`, `--primary`, `--muted`, `--ring`, …) point at these tokens. `--ring` is the accent.
- Produces `messages` (`as const`) in `src/messages/vi.ts` with at least: `siteName`, `nav.{home,browse,search,videos}`, `home.{readNow,watchNow,continueReading,newUpdates,newVideos,seeAll,emptyRow}`, `title.chapter` (e.g. `"Chương"`), `title.episode` (`"Tập"`), `error.{title,retry}`, `a11y.{mainNav,skipToContent}`. `siteName` is a placeholder until the owner names the site.
- Produces `routes` in `src/lib/routes.ts`: `home: "/"`, `browse: "/browse"`, `search: "/search"`, `videos: "/videos"`, `title(slug: string): string` → `/titles/${encodeURIComponent(slug)}`.

- [ ] **Step 1: Write the failing test** `src/lib/routes.test.ts`: `routes.title("dac-sac")` is `"/titles/dac-sac"`; `routes.title("a b")` is `"/titles/a%20b"`.
- [ ] **Step 2: Run** `pnpm test src/lib/routes`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement** `src/lib/routes.ts` and `src/messages/vi.ts` per Interfaces.
- [ ] **Step 4: Run** `pnpm test`. Expected: all pass.
- [ ] **Step 5: Initialise shadcn/ui** with its current CLI (read `pnpm dlx shadcn@latest init --help` first), then `add badge skeleton`. Rewrite the generated colour variables in `globals.css` to point at the tokens above; remove its light theme (the site is dark only). Remove the generator's default CSS (`--background: #ffffff`, Arial).
- [ ] **Step 6: Fonts and layout.** In `layout.tsx` load `Playfair_Display` (weights 600, 700) and `Be_Vietnam_Pro` (400, 500, 600) with `subsets: ["latin", "vietnamese"]`, `display: "swap"`, as CSS variables used by the tokens. `<html lang="vi">`, `metadata.title` from `messages.siteName`, `robots: { index: false, follow: false }` (spec: not indexed). Add a skip link (`messages.a11y.skipToContent`) to `#main`. Delete the `public/*.svg` starter files.
- [ ] **Step 7: Contrast check.** Compute the WCAG ratios of `text`, `muted` and `accent` on `bg` and `surface`, and `accent-ink` on `accent`, with a one-off node script in the scratchpad. Expected: every pair ≥ 4.5. Paste the numbers into the commit body.
- [ ] **Step 8: Run** `pnpm check && pnpm build`. Expected: exit 0.
- [ ] **Step 9: Commit** `feat(ui): add design tokens, Vietnamese fonts, messages and shadcn base`.

### Task 2: Placeholder covers and cards

**Files:**
- Create: `src/lib/cover-palette.ts`, `src/lib/cover-palette.test.ts`, `src/components/placeholder-cover.tsx`, `src/components/cover-card.tsx`, `src/components/video-card.tsx`, `src/components/card-skeletons.tsx`

**Interfaces:**
- Produces `src/lib/cover-palette.ts`: `type CoverPalette = { from: string; to: string; ink: string }`, `COVER_PALETTES: readonly CoverPalette[]` (at least 8 warm, cinematic pairs; no purple), `pickPalette(seed: string): CoverPalette` (FNV-1a 32-bit hash of the seed, modulo length; JSDoc it).
- Produces `<PlaceholderCover seed: string; label: string; ratio: "2:3" | "16:9"; className?: string />`: an `<svg>` with a linear gradient and a simple original shape from the palette, `role="img"`, `aria-label={label}`. Uses SVG attributes, no `style`.
- Produces `<CoverCard title: CardTitle />` and `<VideoCard title: CardTitle />` where `type CardTitle = { slug: string; name: string; type: "COMIC" | "VIDEO"; latestNumber: number; genres: string[] }` exported from `src/lib/placeholder/titles.ts` (Task 3 creates the data; this task creates the type file with only the type). The card is a single link to `routes.title(slug)`, name clamped to 2 lines, meta line `${messages.title.chapter} ${latestNumber}` (or `episode` for video), `Badge` for the first genre. Focus: `focus-visible` ring in accent with offset; hover lift disabled under `motion-reduce`.
- Produces `<CoverCardSkeleton />` and `<VideoCardSkeleton />` with the same box sizes as the cards.

- [ ] **Step 1: Write the failing tests** in `cover-palette.test.ts`: same seed returns the same palette object; `pickPalette("")` returns a palette (no throw); across seeds `"a"`…`"z"` at least 4 distinct palettes are used; every palette's `from`, `to`, `ink` match `/^#[0-9A-F]{6}$/i`.
- [ ] **Step 2: Run** `pnpm test src/lib/cover-palette`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement** `cover-palette.ts`.
- [ ] **Step 4: Run** `pnpm test`. Expected: all pass.
- [ ] **Step 5: Build the components** per Interfaces (frontend-design skill guides the visual detail within the Global Constraints).
- [ ] **Step 6: Run** `pnpm check && pnpm build`. Expected: exit 0.
- [ ] **Step 7: Commit** `feat(ui): add placeholder covers, cover and video cards with skeletons`.

### Task 3: Home page (design A) with header, mobile navigation and states

**Files:**
- Create: `src/lib/placeholder/titles.ts` (data), `src/lib/placeholder/titles.test.ts`, `src/components/site-header.tsx`, `src/components/mobile-nav.tsx`, `src/components/featured-hero.tsx`, `src/components/content-row.tsx`, `src/components/empty-state.tsx`, `src/app/loading.tsx`, `src/app/error.tsx`
- Modify: `src/app/page.tsx` (replace starter), `src/app/layout.tsx` (header, mobile nav, `<main id="main">`)

**Interfaces:**
- Consumes: tokens, `messages`, `routes` (Task 1); cards, skeletons, `PlaceholderCover`, `CardTitle` (Task 2).
- Produces `src/lib/placeholder/titles.ts`: `featuredTitle: CardTitle & { description: string }`, `newComics: CardTitle[]` (≥ 8, original Vietnamese names, one name ≥ 50 characters), `newVideos: CardTitle[]` (≥ 6), `continueReading: CardTitle[]` (3 items). `visibleRows(rows: HomeRow[]): HomeRow[]` where `type HomeRow = { id: string; heading: string; items: CardTitle[]; hideWhenEmpty: boolean }` drops rows with no items and `hideWhenEmpty: true`.
- `<ContentRow row: HomeRow />`: heading + "Xem tất cả" link, a horizontally scrolling list (`overflow-x-auto`, scroll-snap, `scroll-padding`), `<EmptyState>` when items are empty. Cards get `scroll-margin` so a focused card scrolls fully into view.
- `<FeaturedHero title />`: full-bleed, the cover rendered large and blurred behind a dark gradient, title in `font-display`, meta line, primary button "Đọc ngay" (accent background, `accent-ink` text) linking to `routes.title(slug)`.
- `<SiteHeader />`: site name (link home), nav links from ≥ 768 px, search icon link (lucide `Search`, `aria-label`). `<MobileNav />`: fixed bottom bar below 768 px with 4 items (home, browse, search, videos) and lucide icons, `aria-label={messages.a11y.mainNav}`, active item by pathname (client component, `aria-current="page"`). The page has bottom padding so the bar never covers content.
- Home order: hero, "Đọc tiếp" (`hideWhenEmpty: true`), "Mới cập nhật", "Video mới" (16:9 cards).
- `loading.tsx`: hero block and two rows of skeletons in the same sizes. `error.tsx`: client component, message and retry button from `messages.error`.

- [ ] **Step 1: Write the failing tests** in `titles.test.ts`: `visibleRows` keeps a row with items; drops an empty row with `hideWhenEmpty: true`; keeps an empty row with `hideWhenEmpty: false`; keeps input order. Also: every placeholder `slug` is unique, and `newComics` contains a name of 50+ characters.
- [ ] **Step 2: Run** `pnpm test src/lib/placeholder`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement** the data and `visibleRows`.
- [ ] **Step 4: Run** `pnpm test`. Expected: all pass.
- [ ] **Step 5: Build** the components, `page.tsx`, `loading.tsx`, `error.tsx` per Interfaces.
- [ ] **Step 6: Run** `pnpm check && pnpm build`. Expected: exit 0; `/` still listed as prerendered (○).
- [ ] **Step 7: Commit** `feat(ui): build design A home page with header, mobile nav and states`.

### Task 4: Playwright checks and screenshots at three widths

**Files:**
- Create: `playwright.config.ts`, `e2e/home.spec.ts`
- Modify: `package.json` (script `e2e`), `.gitignore` (`/e2e/screenshots/`, `/test-results/` already ignored), `PLAN.md` (Phase 1 ticks)

**Interfaces:**
- `playwright.config.ts`: Chromium only, `webServer` runs `pnpm exec next dev -p 3200` (Next reads `.env` itself; Vitest's `src/**/*.test.ts` include already skips `e2e/`), `baseURL` `http://localhost:3200`, projects for widths 360×780, 768×1024, 1280×800.
- `"e2e": "playwright test"`.

- [ ] **Step 1: Install** `@playwright/test` and Chromium (`pnpm exec playwright install chromium`).
- [ ] **Step 2: Write the tests** in `e2e/home.spec.ts`, run in every width project:
  - `no horizontal page scroll`: `document.documentElement.scrollWidth <= window.innerWidth`.
  - `hero shows title and read button`: heading level 1 visible; link named "Đọc ngay" visible and inside the viewport.
  - `long title stays inside its card`: the card with the 50+ character name has `scrollWidth <= clientWidth` on its title element and the title box height ≤ 2 line heights.
  - `vietnamese text uses the loaded fonts`: `document.fonts.check('16px "Be Vietnam Pro"', "Truyện Đặc Sắc Hữu Nghị")` is true after `document.fonts.ready`.
  - `keyboard focus is visible and scrolls into view`: press Tab until a card in "Mới cập nhật" is focused, its computed `outline-style` (or box-shadow ring) is not `none`, and its bounding box is fully inside the row's visible area.
  - `mobile nav only on small screens`: the `navigation` named `messages.a11y.mainNav` is visible at 360 and hidden at 1280.
  - `reduced motion`: with `page.emulateMedia({ reducedMotion: "reduce" })`, a card's computed `transition-duration` is `0s`.
  - `screenshot`: full-page screenshot to `e2e/screenshots/home-<width>.png`.
- [ ] **Step 3: Run** `pnpm e2e`. Expected: all tests pass in 3 projects. If one fails, fix the component (not the test) and record the cause.
- [ ] **Step 4: Look at the three screenshots** yourself; fix anything that looks broken (clipped text, wrong spacing, overlapping nav) and re-run.
- [ ] **Step 5: Tick Phase 1 in `PLAN.md`:** "Build two different home page designs" and "Stop. I choose one" ticked with the note "Owner chose A from sketches on 2026-12-22; B not built"; the other two tasks ticked only if Steps 3–4 passed.
- [ ] **Step 6: Run** `pnpm check`. Expected: exit 0.
- [ ] **Step 7: Commit** `test(e2e): check home page layout, focus and motion at three widths`.

### Phase report (then stop)

Show the real output of `pnpm check` and `pnpm e2e`, attach the three screenshot paths, list contrast ratios, and list anything not verified. Wait for the owner's approval before Phase 2.
