# Lively cinema

Status: approved by the owner on 2026-12-29, after trying a preview.
Plan for phase 18: `docs/superpowers/plans/2026-12-29-phase-18-lively-cinema.md`.

## 1. What and why

The site looks right but stands still: the only motion is on hover, which a
phone does not have, and pages replace each other with a cut. Browse fills
almost half a phone screen with filters, a comic's page leaves a hole beside
the cover, and the video page has none of the cover's colour.

**Goals**
- Keep the dark cinema, its colours and its two fonts. Add depth and motion.
- Every page belongs to the same look, not only the three in the preview.
- Stay smooth and light on a mid-range phone on a mobile network.

**Not in this work:** new fonts or colours, a light theme, a banner that moves
by itself, videos that start by themselves, and changes to how the admin pages
are laid out.

## 2. Approaches

| Approach | Trade-off | Result |
|---|---|---|
| A. Lively cinema | Keeps most components; CSS and React only | Chosen |
| B. Comic magazine | Strongest character; most components are rebuilt | Not chosen |
| C. Showreel with Motion or GSAP | Most spectacular; about 29 to 46 kB more JavaScript, and heavier on phones | Not chosen |

The preview is on the branch `preview-lively-cinema` (`066b184`). It is a
sketch: its ideas are taken over, but it is not merged.

## 3. Three phases

Each phase is finished, checked and released by itself. A push to `main`
updates the live site, so each release needs the owner's OK.

| Phase | Content | Database |
|---|---|---|
| 18 | Motion and layout on all pages (sections 4 to 8) | No change |
| 19 | Colours taken from each cover (section 9) | New columns |
| 20 | The cover flies from a list to its page (section 10) | No change expected |

Phases 19 and 20 are only outlined here. Each gets its own design first.

## 4. Rules for motion

1. Only `transform`, `translate`, `scale`, `rotate` and `opacity` move. The one
   exception is a small detail, such as a banner dot that gets wider or the edge
   of a card under the mouse.
2. Text has its full strength as soon as it is fully on screen. The only
   exception is a change of page, which is over within the time in rule 4.
3. The first large picture of a page is never hidden at the start, because it
   counts as the moment the page has loaded (LCP).
4. An answer to a tap takes at most 160 ms. A change of page takes at most
   450 ms. Only decoration that nobody waits for may take longer.
5. With "reduce motion" on, nothing moves by itself, on scroll or between pages.
6. Motion that follows the scroll position is CSS (`animation-timeline`) inside
   `@supports`. A browser without it, such as iOS before 26, shows the finished
   state.
7. No new dependency, and nothing may need a change of the security policy.
8. On a phone, bars have a solid background instead of `backdrop-filter`.

All of it lives in one place: the motion part of `src/app/globals.css`, with
the names used below, and `src/components/page-motion.tsx`.

| Name | Does |
|---|---|
| `press` | A card, chip, tile or tab gives way a little under the finger |
| `shimmer` | Light passes over a loading box, instead of blinking |
| `reveal`, `reveal-items` | A row, or each card of a grid, rises as it scrolls in |
| `shelf` | Cards in a sideways row grow as they enter and shrink as they leave |
| `PageIn`, `SkeletonOut` | The page rises into place while its skeleton fades out |

## 5. Frame of every page

- **Top bar:** clear over a banner or a coloured page header, solid after about
  110 px of scrolling. It stays still while pages change.
- **Bottom bar (phone):** one pill slides to the page that opens. On a page
  without a tab, such as a comic, the pill is hidden.
- **Loading:** each skeleton has the same size as its page, so nothing jumps.
  Browse, Videos and Albums get skeletons with their real heading and filters.
- **Back:** the browser's Back button and gesture show the page at once, without
  a transition. Next.js and React do not animate them.

## 6. Pages for readers

**Home**
- The banner reaches behind the top bar. While swiping, the picture moves slower
  than the text; while scrolling down, it sinks and fades. The picture that is
  showing zooms very slowly.
- The banner still never changes slides by itself.
- Rows rise once as they come into view and use the `shelf` effect.

**Browse, Videos and Albums**
- One shared filter bar. Browse has the type as four equal tabs. Categories,
  genres and tags are each one line that swipes sideways, with the active one
  scrolled into view.
- At 360 px the first row of cards starts above the middle of a 780 px screen.
- Search uses the same grid and heading size, and its field lights up on focus.

**Comic**
- On a phone the number of chapters, the age rating and the genres stand beside
  the cover, and the name goes below over the full width. From 640 px all text
  stands beside the cover.
- The cover lands with a short tilt, and light passes over it once.
- Chapters are tiles with a large number. The chapter where reading stopped is
  marked, with its page and a progress line, and opens at that page. Earlier
  chapters get a tick.
- The site only knows the last place in a comic. So the tick means "before the
  place where you stopped", not "read to the end".
- The large number is drawn by CSS from a data attribute. The link's text stays
  "Chapter 3" for screen readers and tests. "2.5" must fit too.

**Video**
- The blurred cover lies behind the player and fades into the page, like on the
  comic and album pages. The player itself is not touched.
- Similar videos use the same cards and effects as the rows on the home page.

**Album**
- Photos rise as they scroll in. Their order and sizes stay, and the first ones,
  which load at once, do not wait. The full-screen viewer stays as it is.

**Reader**
- Reading stays quiet: no motion on comic pages. New are only a thin progress
  line under the top bar and a clearer "Next chapter" card at the end.

**Login and account**
- The wall of covers behind the login form drifts very slowly. The form itself
  does not move while someone types.
- The account page only gets the shared frame.

## 7. Admin

The admin pages are for work, so they stay calm. Their loading boxes get
`shimmer`, because they share that component. Nothing else changes there.

## 8. Checks for phase 18

**Automatic**
- The existing unit, database and e2e tests pass. A test may only be changed
  where this design changes what is on the page, never to hide a fault.
- New e2e tests, at 360, 768 and 1280 px where the width matters:
  - no page has horizontal scroll;
  - with "reduce motion", no animation runs on home, Browse, comic, video, album
    and login;
  - keyboard focus still brings a whole card into view in a `shelf` row;
  - the first cards of Browse, Videos and Albums are where section 6 says;
  - the marked chapter opens at the saved page, and earlier ones have a tick;
  - the bottom bar marks the right tab after each change of page.
- Scrolling home, Browse and a comic page at a quarter of the CPU speed: 95% of
  the frames take at most 20 ms. This is measured by a script and noted in
  `PLAN.md`; it is not part of CI, where the machines differ too much.

**By eye:** every page above at 360, 768 and 1280 px, with drawn sample covers.
Text on pictures keeps a contrast of at least 4.5 : 1, also on a bright cover.

**By the owner, before the release:** home, Browse and a comic on their own
phone. For this check only, the development server is opened to the home network,
with sample data.

## 9. Outline of phase 19: colours from the cover

Its own design: `2026-12-29-cover-colours-design.md`. Where the two differ, that
one counts.

Today each viewer's phone blurs a cover to colour the page, which is heavy. When
a cover is saved, the server can find its main colour with `sharp` and store it
with the title. Pages then draw a plain gradient.

To settle in its own design: colours that are too bright or too dark for text,
albums (their cover is one of their photos), and a command that adds colours to
the covers that exist. The colour of an "Only me" title must reach only the
`ADMIN`, like the title itself.

## 10. Outline of phase 20: the cover flies

Its own design: `2026-12-29-cover-flies-design.md`. Where the two differ, that
one counts. It needs neither the cache nor the fetching ahead described here.

A cover can move from a list to its page only if that page is ready at the
moment of the tap. Today the skeleton comes first, so nothing flies. The page's
data would have to be cached and fetched ahead.

To settle in its own design: the cache must never show a title to someone who may
not see it, and fetching ahead costs requests and mobile data. This has not been
tried. If the cost is too high, the phase is dropped and `PageIn` stays.

## 11. Risks

| Risk | Response |
|---|---|
| Effects feel tiring after a while | All values are in one file; the owner tries it on a phone before the release |
| A real cover is brighter than the drawn ones | The shade behind the text belongs to the text and is checked with a white cover |
| Real phones are slower than the simulation | The owner's check; the slow zoom and `shelf` are the first to go |
| Scroll effects are missing on older iPhones | The page is complete without them |
