# UI refresh

Status: direction A chosen by the owner on 2026-12-25, with three additions in
the same message: upgrade the admin pages, switch the site to English, and fix
the "Recently" row.

## 1. Why

The site looked monotonous: every row had cards of one size, the banner held one
title that was repeated right below it, and all placeholder covers shared one
drawing. The "Continue" row never showed real covers and put videos in upright
boxes.

## 2. Approaches

| Approach | Trade-off | Result |
|---|---|---|
| A. Upgraded dark cinema | Reuses most components; looks best with real covers | Chosen |
| B. Comic magazine | Strongest character; new fonts, colours and most components | Not chosen |
| C. Bright library | Easy to scan; looks empty with few titles | Not chosen |

No template was copied. The layouts were looked at only (WEBTOON, Tapas, MANGA
Plus, GlobalComix, Vimeo, BiliBili), so there is no licence to record.

## 3. Rules

- **One shape per list.** A list of comics only uses 2:3 posters with the name
  on the cover. A list with any video uses 16:9 frames with the name below.
- **A comic in a 16:9 frame** stands uncropped in front of its own blurred cover
  (`FrameArt`). A video's thumbnail fills the frame. In a card the poster stands
  on the right, so the labels on the left never cover it.
- **Home posters** form a two-line mosaic from 5 comics up. The first poster is
  large; with an even number the last one is too, so no hole is left
  (`largePosters`).
- **"New"** means published in the last 7 days. An older comic with a chapter
  that new says "New chapter".
- The banner takes turns between the newest comics and videos, up to 5. It never
  moves by itself. Rows leave out what the banner shows, unless fewer than 6
  titles would be left.
  A comic without a published chapter is never in the banner.
- **Keyboard:** Tab always brings the whole card into view (`ScrollTrack`).
- No new dependency. Fonts and colours stay; one green is added for "Published".

## 4. Recently viewed

The history stays in the browser (`localStorage`). It knows slugs and saved
names only, so the row asks `GET /api/recent-titles` for the current cards:

- covers and names are always current, also for history saved before this change;
- a title that was unpublished or deleted drops out;
- if the server cannot answer, the row shows the saved names with placeholder
  covers.

A comic shows its chapter, page and a progress bar. The bar needs the number of
pages, which the reader saves from now on, so older entries have no bar until
the chapter is opened again. Videos have no bar: the player does not report the
position.

## 5. Admin

- A sidebar from 1024 px and a scrolling bar below it, with the current page
  marked.
- Library: counts, "Needs attention", filters in the URL (`?show=`), covers.
- Title and chapter pages: work on the left, publishing and cover on the right.
  A checklist shows what is missing before a title can be published. The server
  rule in `setTitlePublished` still decides.

## 6. Language

All text is English, in `src/messages/en.ts`. Names, genres and categories in
the database are content and are not translated.
