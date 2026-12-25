# Photo albums

Status: layout A and the rest of this proposal approved by the owner on
2026-12-25 ("A, go ahead").

## 1. What and why

The owner also wants to share photos. An album is the third kind of title, next
to comics and videos: one name, one description, one set of genres and many
photos that belong together.

**Goals**
- Friends open an album on a phone, see every photo uncropped, and swipe.
- The owner picks many photos at once and does not wait at each step.
- Albums appear wherever titles do: home, Browse, Search, "Recently viewed".

**Not in this phase:** captions or genres per photo, albums inside albums,
downloads, HEIC files, automatic sorting by date taken, slideshow, albums in the
home banner.

## 2. Approaches

| Approach | Trade-off | Result |
|---|---|---|
| A. Justified rows | Every photo whole, both edges straight, reads left to right. Suits mixed portrait and landscape | Chosen |
| B. Equal squares | Calmest grid, but crops every photo | Not chosen |
| C. Masonry columns | Whole photos, but the order is hard to follow and the bottom is ragged | Not chosen |

Looked at only, nothing copied: Flickr, SmugMug, Google Photos, and the
documentation of PhotoSwipe and react-photo-album.

## 3. Reader side

- **Card:** a 16:9 frame like a video's: the cover photo large, two more photos
  beside it, and "24 photos" in the corner. One photo fills the frame; two stand
  side by side.
- **Albums page** (`/albums`): genre chips and the grid of cards.
- **Album page:** a header like a comic's, without a poster, then the photos.
- **Rows:** a photo's width follows its ratio, so all photos in a row are equally
  tall. The browser does this with flexbox from sizes the server knows, so
  nothing jumps while the photos load, and it works without JavaScript.
  Ratios are rounded to the nearest entry of a list, because the project has no
  inline styles. Camera ratios (3:2, 4:3, 16:9, 1:1 and so on) are in the list
  exactly. A photo cut by hand to an odd ratio can lose up to about 3% in the
  grid; the viewer always shows it whole. Panoramas wider than 3:1 and strips
  narrower than 9:21 are cut to those limits in the grid.
- **Viewer:** full screen, swipe or arrow keys, pinch or double tap to zoom, and
  "5 / 24". The address ends in `#photo-5`, so the phone's Back button closes the
  photo and not the album, and a link to one photo works.
- **Home:** a "New albums" row after the videos, hidden while there is no album.
- **Recently viewed:** an album has no progress bar.

## 4. Admin

- Choosing "Album" when adding a title. The type never changes afterwards.
- **Photos panel:** pick files, and they upload at once in file-name order.
  After each batch the photos are saved and processed in the background, so
  there is no separate "Process" button and a lost connection costs one batch at
  most.
- One bad file fails alone. Its tile says why, with "Try again" and "Delete".
- Drag a tile, or use its arrow buttons (a phone cannot drag), to change the
  order. "Use as cover" picks the cover; without a choice it is the first photo.
- Photos can be added, moved and deleted while the album is published. Readers
  only ever see processed photos. The last photo of a published album cannot be
  deleted.
- Publishing needs a rights note, an age rating and at least one processed photo.
- Deleting an album deletes its photos. The question before it says how many.

## 5. Data

- `TitleType` gets `ALBUM`.
- `Photo`: titleId, position, status (`PROCESSING`, `READY`, `FAILED`), error,
  sourceKey, imageKey, thumbKey, width, height. A database CHECK refuses a
  `READY` photo without its files and size.
- `Title.coverKey` holds the small file of the photo chosen as the cover. Empty
  means "the first photo".
- The migration only adds things.

| File | Bucket | Key | Size |
|---|---|---|---|
| Original | private, deleted after processing | `uploads/albums/<title>/<uuid>.<ext>` | up to 30 MB |
| Large | public | `albums/<title>/<photo>/<run>/large.webp` | 2048 px on the long edge |
| Small | public | `albums/<title>/<photo>/<run>/thumb.webp` | 800 px on the long edge |

Public files carry no metadata, so a phone's GPS position is never published.
Chapters and photos share one background queue, so a small server converts one
of them at a time. Photos still processing when the server stops are marked
`FAILED` at the next start, like chapters.

## 6. New dependency

`yet-another-react-lightbox` 3.33.2 (MIT, no dependencies of its own, supports
React 19). Swiping, pinch zoom, focus handling and screen reader labels are easy
to get wrong by hand. PhotoSwipe 5 was the other candidate; its last release is
from May 2024. The viewer is downloaded when an album page opens, not on other
pages.
