# The cover flies to its page (phase 20)

Status: approved by the owner on 2026-12-29.
Plan: `docs/superpowers/plans/2026-12-29-phase-20-cover-flies.md`.
Follows section 10 of `2026-12-29-lively-cinema-design.md`.

## 1. What and why

A tap on a card replaces the whole page. First comes a grey skeleton in the shape
of a comic, also for videos and albums, and then the page. Nothing connects the
card with what follows.

In this phase the cover of the tapped card moves to its place on the new page. Its
name and its colours are there at once, before the server has answered.

**Goals**
- The cover starts to move right after the tap, on a slow connection too.
- The page is not noticeably later than today.
- No extra requests, no cached pages, and no new way to see a hidden title.

**Not in this work:** a flight on the way back (the browser's Back button shows
no such animations, by design of React), flights into the comic reader, pages
that slide sideways, and the admin pages.

## 2. Two ways, and what a trial showed

| Way | Cost | Result |
|---|---|---|
| Load each page ahead, so it is ready at the tap (the first outline) | One server request for every card on screen, cached pages that must respect logins and hidden titles, and still no flight when the page is not ready in time | Not chosen |
| **The skeleton shows the tapped cover** | None: the card already has the picture, the name and the colours | Chosen |

The second way was tried on 2026-12-29 with a production build, sample data and
Chromium at phone size:

| Measured | Result |
|---|---|
| Start of the flight after the tap | 30 to 50 ms, also when the server answered 600 ms late |
| Page visible, fast server | About 365 ms, and about 330 ms without a flight |
| Cover when the page replaces the skeleton | Does not move |
| Processor at a quarter of its speed | Skeleton after 59 ms, longest frame 35 ms |
| One video in two rows of the home page | Flies from the card that was tapped |
| Reduced motion | No flight, same content |

**Not tried then:** Safari, a real phone, covers from the real CDN, and a tap on
"Similar videos". While the plan was written, Safari's engine (WebKit) and similar
videos were tried and work.

## 3. How it works

1. **The tap.** The card remembers its title and a name for its picture that no
   other card on the page has. This is kept in the memory of the open tab only.
2. **The skeleton.** Next has loaded it ahead, as today, so it can show at once.
   If the remembered title is the one in the address, it draws that cover, name
   and light. Its picture has the same name, so the browser moves the one to the
   other.
3. **The page.** It arrives and replaces the skeleton. Its cover has the same name
   and the same place, so it stands still while the text appears around it.

Without a remembered title (a typed address, a reload, a link in a text) the
skeleton looks as it does today.

The memory, the link of a card and the two ends of a flight are in
`src/components/cover-flight.tsx`. The skeleton is `src/components/title-skeleton.tsx`,
and it shares its boxes with the pages through `src/components/title-layout.ts`.
Cards and pages only wrap their picture.

## 4. What happens where

| Tapped | On the new page |
|---|---|
| Comic card (poster or wide frame) | The poster flies to the cover |
| Video card, also under "Similar videos" | The picture flies to the place of the player and stays there until the player shows something |
| Album card | No flight, because an album page has no cover. Name and light are there at once |
| Button on the home banner | No flight, because on a phone that picture fills the banner and fades out. Cover, name and light are there at once |
| Comic under "Recently viewed" | Opens the reader, as today |

The skeleton takes the shape of the type: comic, video or album. The parts it does
not know, such as the description, stay as shimmering boxes, so the page keeps its
height.

## 5. Motion

- A flight takes 300 ms with the curve `--ease-soft`. React waits for a running
  animation before it shows the page: with 420 ms the page came about 130 ms later
  in the trial. So 300 ms is the upper limit.
- After a flight the cover does not also tilt into place (`cover-land`). That
  effect stays for pages opened without one.
- Text still rises with `PageIn`. The bars at the top and bottom stand still.
- Taps during a flight reach the page, as today.
- Reduced motion switches the flight off. A browser that cannot do it shows the
  new page without it.

## 6. Things that went wrong in the trial

- **A cover that is not in the browser's cache delayed everything.** React waits
  for a picture that loads eagerly, and meanwhile the skeleton of the home page
  showed for 300 ms. A picture with an `onLoad` handler is not waited for. The
  skeleton must use one, and a test must hold this.
- **The skeleton must check the address.** Otherwise a later link without a card
  would show the cover of the card tapped before.
- **Names must differ for each card, not for each title.** A title can stand in two
  rows of one page, and React refuses two pictures with the same name.
- **The top bar looked solid** while a skeleton stood there. It is clear only on a
  page that can scroll, so the skeleton is now at least as tall as the screen.

Found while writing the plan:

- **The grey boxes of all skeletons have been invisible since phase 18**, also on the
  live site. Only the light that passes over them could be seen. Their class
  `shimmer` has the name of a class in shadcn, which hides the ground. The first
  task repairs this.
- **The cover of a comic stood at the bottom of its row**, so a long text beside it
  would have moved it when the page arrives. It now stands at the top.
- **On a wide screen the name of a comic can move a little** when the page arrives,
  because it stands on top of a text whose length is not known. On a phone it does
  not move.

## 7. Privacy

The skeleton shows only what the tapped card showed. The page itself is loaded and
checked as today: login, and only published titles. If a title was hidden in the
meantime, its name is visible for a moment longer and then comes "not found". The
memory is gone when the tab is closed or reloaded, and nothing is stored on the
device.

## 8. Checks

**Automatic**
- A tapped comic and a tapped video fly: the browser runs an animation from the
  size of the card to the size on the page.
- The skeleton shows the name and the cover while the server's answer is held
  back, also when the cover is not in the cache.
- An album, a banner button and a plain link show the right skeleton, never
  another title's cover.
- A title in two rows flies from both, with no error in the console.
- Reduced motion: no animation. Back: the list is where it was.
- Nothing jumps when the page replaces the skeleton, for all three types.
- The existing tests pass.

The browser tests run on the development server, which does not load skeletons
ahead. The time of the start is therefore measured by a script on a production
build, as in the trial.

**By the owner:** a comic, a video and an album on their own phone, before the
release.

## 9. Release

No new dependency, no migration and no new environment variable. Going back means
going back to the code of phase 19.

## 10. Risks

| Risk | Response |
|---|---|
| Safari behaves differently | Try it in Playwright's Safari engine while building, and on an iPhone if there is one. Without support the page works as today |
| A flight on every tap becomes tiring | One value in `globals.css` holds its length, and it can be switched off there |
| A Next update changes how skeletons are loaded ahead | The script of section 8 shows it. The page still works, only the flight is missing |
