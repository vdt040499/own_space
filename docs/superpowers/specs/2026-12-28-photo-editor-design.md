# Editing album photos

Status: the owner asked on 2026-12-28 to plan this and build it right away, after
reading the two limits in section 2.

## 1. What and why

The owner wants to fix album photos on the site itself: crop, turn, filters, a
clearer picture, and the other basics. Today a photo has to be edited in another
app, deleted and uploaded again.

**Goals**
- Edit a processed photo from the full-screen view on the album's edit page, on a
  phone or a computer.
- Crop (free or a fixed shape), turn by 90 degrees, mirror, straighten.
- Brightness, contrast, saturation, warmth, clarity and sharpness, and filters
  that set them in one press.
- Open an edited photo again and change the same edit, or go back to the picture
  from before it, at any time.

**Not in this phase:** editing several photos at once, drawing or text on a
photo, retouching, noise reduction, and repairing blurred photos with AI.

## 2. Limits

- The uploaded file is deleted after processing. Edits start from the large WebP
  file, whose long edge is at most 2048 px, so a small crop has few pixels.
- Clarity and sharpness raise local contrast. They help a soft or hazy photo, and
  cannot bring back a photo that is out of focus or moved.

## 3. Approaches

| Approach | Trade-off | Result |
|---|---|---|
| A. Save the settings and the unedited file; the server makes the new files, with the same colour code as the browser's preview | Nothing is lost by editing again, and the preview is what gets saved. One more file per edited photo | Chosen |
| B. The browser draws the edited photo and uploads it | Little server code, but each edit loses quality, the original is gone, and Safari cannot write WebP | Not chosen |
| C. `sharp` on the server and CSS filters for the preview | Two sets of formulas that do not match, and CSS cannot sharpen | Not chosen |
| D. An image editor package | Quick, but heavy on a phone, with its own look | Not chosen |

## 4. How it works

1. **Edit** in the full-screen view opens a dialog. The browser loads the unedited
   picture through this site (`/admin/photos/[id]/source`): a canvas cannot be
   read after drawing a picture from the CDN's address.
2. Every change draws a preview of at most 1024 px. The colour code in
   `src/lib/photo-tone.ts` works on plain pixels and runs on both sides.
3. **Save** sends only the settings. The server applies them to the unedited file,
   always in this order: mirror, turn, straighten, crop, colours. It then stores
   new files under new addresses, so no cache shows the old ones.
4. The row changes under the album's lock, and only if the photo still has the
   files the edit started from. Otherwise the new files go and the answer is
   `photo_changed`.
5. The old files are deleted through the deletion list. If the photo was the
   chosen cover, the album points to the new small file.

Saving with every setting at zero brings the unedited file back, byte for byte,
and forgets the edit.

**Straightening** keeps the picture's shape: it cuts the largest upright
rectangle of the same shape from the turned picture, so no empty corners show.

**Filters** only set the sliders, so any of them can be changed afterwards. Each
filter is shown on the photo itself, and its strength goes from 10 to 100%.

**Beauty filters** (asked for by the owner on 2026-12-28, "like beauty apps") add
three sliders: smooth skin, glow and rosy. Smoothing is a guided filter in
`src/lib/photo-beauty.ts`: small differences in skin-coloured places go, eyes, hair
and outlines stay. It finds skin by colour, so warm wood or sand is smoothed a
little too, and a black-and-white photo is not. Changing the shape of a face or
the size of eyes is left out on purpose.

**Film, classic and artistic filters** (also asked for on 2026-12-28) add six
sliders: fade, dark edges, teal and orange, sepia, film grain and brush strokes.
Filters are in five groups, one on screen at a time, so the strength stays near.
Grain comes from the position of a pixel, not from chance, so the preview and the
saved photo have the same grain. Brush strokes are a Kuwahara filter in
`src/lib/photo-paint.ts`.

## 5. Data

| Column of `Photo` | Meaning |
|---|---|
| `uneditedKey` | Private-bucket key of the large file from before the first edit; empty for a photo that was never edited |
| `edit` | The settings as JSON, checked with Zod when read |

The unedited file is always in the private bucket, also for a public album: the
owner may have cropped something out on purpose. Taking the "Only me" mark off
leaves it there. It is deleted with the photo or the album.

The migration only adds the two columns. No new dependency.

## 6. Tests

- Unit: the crop and straightening arithmetic, the colour code, the input schema,
  and the server's rendering (direction of turns, no dark corners).
- Database: first edit, second edit from the same original, back to the original,
  the cover follows, a photo that changed meanwhile, deleting, and releasing.
- e2e: turn, crop and filter a photo, see it as a reader, go back; the dialog fits
  at 360 px; a `READER` gets 403 for the source.
