# Standalone videos with a category and tags

Status: approved and built (local video driver; the live Bunny check is pending).
Replaces the `Episode` parts of `2026-12-22-comic-video-site-design.md` and of
the Phase 5 plan. To be built before Phase 5 Task 6 (live Bunny check).

## 1. Goal

The videos are not a series. Each one stands alone, sits in exactly one
category and has any number of tags. Tags filter the list and drive the
"similar videos" suggestions. Comics do not change.

Not included: videos in several categories, nested categories, filtering by
several tags at once, playlists, and suggestions based on viewing history.

## 2. Data model

| Table | Change |
|---|---|
| `Category` | New: id, name (unique), slug (unique) |
| `Title` | New `categoryId`, optional. Deleting a category in use is refused |
| `Genre`, `TitleGenre` | Unchanged. These are the tags, shared with comics |
| `Episode` | Becomes `Video`: `titleId` (unique), `bunnyVideoId`, `durationSec`, `status`, `error`. `number`, `name` and `publishedAt` go away |

Rules:

- Creating a `VIDEO` title creates its `Video` row in the same transaction.
- A title's type is fixed once it is created.
- `Video.status` only describes the file: `DRAFT`, `PROCESSING`, `READY` or
  `FAILED`. Being public is decided by `Title.status` alone, so there is one
  publish button.
- Publishing a video needs a rights note, an age rating, a category and
  `Video.status = READY`. Comics keep their current rules.
- Database CHECKs as a last guard: a comic has no category, a published video
  title has one, and `Video.status` is never `PUBLISHED`.

**Migration.** It gives every existing `VIDEO` title a `Video` row. If a title
has more than one episode it stops with an error instead of dropping data. The
development database has one draft video title and no episodes, so nothing is lost.

## 3. Pages

**`/videos`**: category chips, then tag chips, then the grid. Filters are in the
URL: `/videos?category=<slug>&tag=<slug>`. One tag at a time, as on `/browse`.
Only categories and tags that have a visible video are listed, and the tags
follow the chosen category. Unknown values are ignored. Changing the category
clears the tag.

**`/titles/<slug>` for a video**: player, name, category link, tag links,
description, then "Video cùng thể loại". The episode list, the previous and next
buttons and `/titles/<slug>/episodes/<n>` are removed. The signed player URL is
still made only after the login and visibility checks.

**Cards**: a video shows its duration where a comic shows its latest chapter.

**Home**: the "Tiếp tục" row still includes opened videos and links to the
video's page. The position inside a video is remembered by the Bunny player.

## 4. Similar videos

At most 12 visible videos, never the current one:

1. Videos sharing at least one tag, most shared tags first. Ties go to the same
   category, then to the newest.
2. If there is still room, other videos from the same category, newest first.

One indexed database query, no stored scores. With no match the section is hidden.

## 5. Admin

- **Categories**: `/admin/categories`, add, rename and delete, sharing the
  genre manager's component.
- **Video title page**: one page for the details, category, tags, cover, upload,
  processing status, preview and publish button. The episode pages are removed.
- **Replacing the file**: only while the title is unpublished. Publishing and
  preparing an upload both lock the title row, so a video cannot be published
  while its file is being replaced.
- **Deleting a video title** also deletes the video at the provider. Comics
  still have to be empty first.

## 6. What stays

`VideoService` and both drivers, the signed resumable upload, the webhook, the
periodic recheck and the player component. `episode-sync` becomes `video-sync`
with the same logic, without the `PUBLISHED` case.

## 7. Tests

- **Database**: publish rules, category in use, one video per title, the lock
  between publishing and replacing, similar-video order and top-up, and hidden
  videos never listed or suggested.
- **e2e**: create, upload and publish a video in one page; filter by category and
  tag at 360, 768 and 1280 px; open a similar video, with only one player in
  the DOM; an unpublished video gives a 404 and no player URL.
- The existing upload, resume, webhook and recheck tests stay, adapted.
