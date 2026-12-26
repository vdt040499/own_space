# Downloading albums, photos and videos

Status: approach A approved by the owner on 2026-12-26, with one change:
downloading is a permission the owner gives to each account. This document is
waiting for the owner's review.

## 1. What and why

Friends can look at albums and videos but cannot keep a copy. The owner wants
to let chosen friends download a whole album, one photo or a video.

**Goals**
- Download one photo from the full-screen view, a whole album as one ZIP file,
  and a video as an MP4 file.
- The owner decides on the People page who may download. The `ADMIN` always may.

**Not in this phase:** comic chapters, choosing several photos, saving straight
into the iPhone's Photos app (files go to the Files app), a permission per
title, and a log of who downloaded what.

**What the permission cannot do:** a photo on the screen can always be saved
with a long press or a screenshot. The permission controls the download buttons
and their addresses, not that.

## 2. Approaches

| Approach | Trade-off | Result |
|---|---|---|
| A. Through the site's own server | Login and permission are checked every time, files get good names, Bunny's addresses stay hidden. Uses the server's bandwidth | Chosen |
| B. Direct links to the CDN | Light for the server, but a link works for anyone who has it, and videos may open instead of downloading | Not chosen |
| C. ZIP files made in advance | Fast, but doubles the storage and must be rebuilt after every change | Not chosen |

## 3. Who may download

| Account | Published titles | Drafts and "Only me" titles |
|---|---|---|
| `ADMIN` | Always | Always |
| `READER` with the permission | Yes | No |
| `READER` without it | No | No |

- The permission is one switch per account and covers photos, albums and videos.
- **It is off for every existing and every new account** until the owner turns
  it on.
- On the People page each account gets a button, **Allow downloads** or **Stop
  downloads**, and a "Can download" badge while it is on. No question is asked
  first, because the change is easy to undo.
- A shared account can have it too. Then everyone who uses that login can
  download.
- The permission is read from the database on every request. Turning it off
  works from the next request; a download that is already running finishes.
- Without the permission the buttons are not shown, and the server refuses the
  addresses as well.

## 4. What the user sees

**One photo.** A download button in the toolbar of the full-screen view, on the
album page and on the admin preview and edit pages. The file is the stored WebP
image, up to 2048 px on the long edge, named like `summer-trip-005.webp`. The
originals are deleted after processing, so nothing larger exists.

**A whole album.** A **Download album** button at the top of the album page and
of the admin preview page. The file is `summer-trip.zip`, with the photos in
album order under the same names as above. The browser cannot show a percentage,
because the size is not known in advance. After a broken connection the download
starts again from the beginning.

**A video.** A **Download video** button under the player, and under the preview
on the admin edit page, with the quality in its label, such as "Download video
(720p)". The file is `summer-trip.mp4`, in the best quality that exists as MP4,
up to 1080p. A broken download can continue where it stopped if Bunny's CDN
supports it (section 9). The button is absent when the video has no MP4 file or
Bunny cannot be asked.

- The number of a photo is its place among the processed photos, the same number
  the readers' full-screen view shows.
- Names use the title's link name (slug), so they are plain letters on every
  device.
- A refused album or video download shows a short text page; the phone's Back
  button returns to the title.

The Terms page now asks people not to "download the content". That sentence
becomes: "Please do not share the account or repost the content elsewhere.
Download only if the owner has allowed it for your account."

## 5. Addresses and rules on the server

| Address (`GET`) | Answer |
|---|---|
| `/api/downloads/photos/[id]` | One WebP file |
| `/api/downloads/albums/[slug]` | A ZIP file |
| `/api/downloads/videos/[slug]` | An MP4 file, whole or in part |

Every route checks in this order, and validates its input with Zod:

| Case | Status |
|---|---|
| Not logged in, or blocked | 401 |
| No permission | 403 |
| Input invalid, title missing or of another type, not visible to this account, no processed photo, or no MP4 | 404 |
| Over the limit | 429 with `Retry-After` |
| Storage or Bunny cannot be reached | 503 |

A `READER` gets the same 404 for a draft as for a title that does not exist.
Visibility uses the existing rule in `src/server/catalog/visibility.ts`; only
the `ADMIN` skips it.

**Limits per `READER` account**, in memory like the other limits:

| What | Limit per hour |
|---|---|
| Albums | 10 |
| Photos | 300 |
| Video requests | 30 |

Continuing a video is a new request and counts, which is why that limit is
higher than the number of videos anyone needs. The `ADMIN` has no limit here;
the general limit per IP address still applies to everyone.

All answers send `Content-Disposition: attachment`, `Cache-Control: private,
no-store` and `X-Content-Type-Options: nosniff`.

## 6. How the files are made

**ZIP.** A small writer of our own puts photos into the archive without
compressing them, since WebP is already compressed. It holds one photo in
memory at a time, makes no temporary file, and waits when the reader's
connection is slow. A photo over 10 MB is an error, so 300 photos stay below the
4 GB limit of the simple ZIP format.

- The first photo is read before the answer starts, so a storage problem gives a
  503 and not a broken file.
- If a later photo cannot be read, the connection is cut. The browser then
  reports a failed download. The archive never silently misses a photo.
- When the reader cancels, reading from storage stops too.

Photos come from the bucket that `imageBucket` names, so "Only me" albums work.

**MP4.** `VideoService` gets two methods: one tells whether an MP4 exists and in
which quality, the other opens it, optionally from a byte position. The Bunny
driver reads `hasMP4Fallback` and `availableResolutions` from the API and takes
the file from the same folder as the thumbnail, with the site's address as
referrer. The API key is never sent to the CDN. The server passes the bytes on
without storing them.

- A download may take longer than the 30 seconds allowed for other requests to
  Bunny. The limit applies to waiting for data, not to the whole transfer.
- The answer about the MP4 is kept in memory for 5 minutes and is asked for only
  when the account may download. The page does not wait for it.
- The local driver serves a tiny file, so tests need no network.

## 7. Data

One migration, which only adds a column:

```prisma
model User {
  /// May download photos, albums and videos. The ADMIN always may.
  canDownload Boolean @default(false)
}
```

The session's user gets `canDownload`, true for the `ADMIN` or when the column
is true. Pages and routes read only that value, so the rule exists once. No new
dependency and no new environment variable.

## 8. Parts

| Part | Job |
|---|---|
| `prisma/` | The column and its migration |
| `src/server/auth/session.ts`, `require.ts` | `canDownload` on the user, and a `requireDownloader()` guard for the routes |
| `src/server/admin/people.ts` and the People page | Turn the permission on and off, for `READER` accounts only |
| `src/server/downloads/` | Find what an account may download, name the files, count the limits |
| `src/server/downloads/zip.ts` | The ZIP writer. Knows nothing about albums |
| `src/server/video/` | The two new methods in both drivers |
| `src/app/api/downloads/` | The three routes |
| `PhotoViewer`, `PhotoGallery`, `PhotoReview`, `AlbumDetails`, `VideoDetails`, admin preview and video section | The buttons, shown only when allowed |
| `test/require-auth.test.ts` | Accepts `requireDownloader(` as a guard |
| `src/messages/en.ts` | All new texts and the Terms sentence |
| `docs/bunny-setup.md`, `docs/deploy.md`, `CLAUDE.md`, `PLAN.md` | MP4 setting, how to give the permission, one security rule, Phase 12 |

The rule for `CLAUDE.md`: "Downloads need `requireDownloader`: the `ADMIN`
always may, a `READER` only with `canDownload`."

## 9. What the owner does on Bunny

Videos have no download button until this is done. Albums and photos do not
depend on it.

1. In the library's encoding settings turn on **MP4 fallback**, and **Keep
   original files** if videos may need encoding again later. Both add storage,
   at $0.01 per GB per month and region. Delivery to Asia costs $0.03 per GB.
2. New uploads get MP4 files by themselves.
3. Older videos must be encoded again, which works only if their original file
   was kept. Otherwise they must be uploaded again.

Encoding again does not unpublish a video on the site, because the site stops
asking about a video once it is ready. Bunny's documents do not say whether the
video stays playable meanwhile, so try it with one video first.

They also do not promise that Stream's MP4 files can be continued after a break.
The server passes on whatever Bunny answers, so a download works either way.
Both points are part of the check on the live site.

## 10. Costs

- Album photos are read from Backblaze directly, not through the CDN. Downloads
  are free up to three times the stored data each month, then count toward the
  $0.10 daily cap in `docs/b2-setup.md`. Reaching that cap also stops images
  that the CDN has not cached. The hourly limits and the permission keep this
  unlikely; the cap's 75% email is the warning.
- Every download also passes through the site's server and uses its traffic
  allowance.

## 11. Tests

- **Unit tests:** the ZIP writer (a known CRC, order, names, a failed photo, a
  cancelled download), file names, the choice of quality, `Range` handling, the
  Bunny driver with fake answers, and that the API key never goes to the CDN.
- **Database tests:** the permission is off by default; turning it on and off;
  the owner's account cannot be changed this way; every row of the tables in
  sections 3 and 5.
- **End to end:** a `READER` without the permission sees no buttons and gets 403;
  the owner turns it on and the same account downloads a photo, an album and a
  video; the ZIP opens with the right files; turning it off works at once; a
  logged-out visitor gets 401; the owner downloads a draft; the buttons fit at
  360, 768 and 1280 px.

**Done when:** all tests pass. After deploying, the owner downloads a photo, an
album and a video on a real iPhone and Android phone, also from the site opened
from the home screen, and gives the permission to the friends who should have it.
