# Choosing and framing a cover

Status: approved by the owner in chat on 2026-12-26.

## 1. What and why

A cover is always cut around its middle, so a face at the edge is lost. A video
also gets Bunny's thumbnail once, and after another cover is picked there is no
way back to it.

**Goals**
- Drag and zoom a picture inside the cover's own shape (2:3 for comics, 16:9
  for videos) before it is saved.
- For a video, go back to Bunny's thumbnail or one of its other stills at any
  time.
- For a video with an MP4 file, choose the second to take the picture from. The
  frame at that second is shown while the slider moves.

**Not in this phase:** albums (their cover is one of their photos), framing an
uploaded cover again without choosing the file again (originals are not kept),
and choosing a second for videos without an MP4 file.

## 2. How it works

1. The picture comes from a file, from Bunny's stills or from a frame of the
   MP4 file. In every case the browser then holds an image file.
2. The dialog shows it in the cover's shape. Drag, arrow keys and a zoom slider
   move it. It always fills the shape.
3. "Save cover" uploads that image with the signed URL used before, and sends
   the part to keep as four fractions of the upright picture.
4. The server checks the file as before, cuts out that part and scales it down.
   The old cover and the original are deleted through the deletion list.

A cover made from the video gets the key of an automatic cover (`auto-…`), so
replacing the video file replaces it too. An uploaded one stays.

**Why not store a position instead of cutting:** covers are kept 600 px wide, so
zooming into one would be blurry, and every place that shows a cover would have
to know the position.

## 3. Taking a frame

Bunny can take its thumbnail from a chosen time only when a video is created
(https://bunny.net/docs/reference/video_createvideo). So the browser opens the
MP4 file, jumps to the second and draws the frame on a canvas. A canvas can only
be read when the video comes from the same address, so the file is passed
through this site, as downloads are.

Without an MP4 file (`docs/bunny-setup.md` section 3) only the stills are shown.

## 4. Addresses

Both check for the `ADMIN` role and also work for drafts and "Only me" titles.

| Address | Answer |
|---|---|
| `/admin/titles/[id]/stills` | Every different still, as one multipart answer |
| `/admin/titles/[id]/video-file` | The MP4 file or the part asked for |

## 5. Tests

- Unit: the framing arithmetic, cutting (also for a photo turned by EXIF), the
  input schema, reading Bunny's stills.
- Database: a cover is cut, and one from the video is marked automatic.
- e2e: drag and save, back to Bunny's still, choose a second and see its frame,
  a `READER` gets 403 for both addresses.
- By the owner: a real MP4 file from Bunny, and an iPhone.
