# Deleting comics in one go, and cleaning up leftover files

Status: both parts requested by the owner on 2026-12-26. This document is
waiting for the owner's review.

## 1. What and why

Deleting a title, chapter or photo also deletes its files on Backblaze B2 and
its video on Bunny. Two things are missing:

1. A comic that still has chapters cannot be deleted. The owner has to delete
   every chapter first.
2. A file that could not be deleted (B2 or Bunny is down, or the server restarts
   in the middle) stays there for good. The app writes a log line and forgets it.

**Goals**
- Delete a comic with all its chapters in one step, after a question that says
  how many chapters go with it.
- Remember every file that has to go, and keep trying until it is gone.

**Not in this phase:** a bin or undo, deleting several titles at once, and
finding files left behind before this phase. Deletion stays final.

## 2. Approaches for leftover files

| Approach | Trade-off | Result |
|---|---|---|
| A. Write the files on a list in the database in the same step that deletes the rows, then delete them and cross them off | Survives a restart at any moment. One new table | Recommended |
| B. Write a file on the list only after its deletion failed | Fewer writes, but a restart in the middle of a big comic still loses the rest | Not chosen |
| C. Search the buckets now and then for files nothing refers to | Also finds old leftovers, but the B2 key may not list files, and a mistake could delete files in use | Not chosen |

## 3. Deleting a comic with its chapters

- `deleteTitle` no longer refuses a comic that has chapters. In one transaction,
  with the title locked, it lists all files, writes them on the list and deletes
  the title. The database removes chapters, pages, genre links and reading
  history with it, as it does today for other titles.
- The files are the cover, every page, and the originals of chapters that have
  not finished or have failed.
- It works for drafts, published comics and "Only me" comics alike.
- A chapter that is being processed does not block the deletion. Its job finds
  that the chapter is gone and removes the files it has written.
- If a chapter is added (by the import tool, for example) while the comic is
  being deleted, the request that adds it gets `not_found` instead of an
  unexpected error.
- The transaction may take up to 60 seconds, like the one that takes off
  "Only me", because a long comic has thousands of pages.

**The question before deleting**

| Title | Text |
|---|---|
| Comic with chapters | "12 chapters and all their pages will be deleted with this comic. This cannot be undone." |
| Comic without chapters, video | "Delete this item? This cannot be undone." (as now) |
| Album with photos | "24 photos will be deleted with this album. This cannot be undone." (as now) |

## 4. The list of files to delete

One new table, `PendingDeletion`:

| Column | Meaning |
|---|---|
| `id` | |
| `store` | `PRIVATE` or `PUBLIC` (B2 buckets) or `VIDEO` (Bunny) |
| `key` | The object key or the Bunny video id, never a URL |
| `attempts` | How many tries have failed, starts at 0 |
| `nextTryAt` | When the periodic job may try it |
| `createdAt` | |

`store` and `key` are unique together, so a file is listed once. For example, an
album's cover is also one of its photos.

**What happens to a file**

1. The transaction that removes the last reference to it also writes it on the
   list, with `nextTryAt` 10 minutes ahead. If the transaction fails, neither
   happens.
2. Right after the transaction the app deletes the files, 8 at a time, and
   crosses off those that are gone. The owner does not wait for this. This first
   pass stops at the first failure and leaves the rest to the periodic job.
3. The periodic job runs every minute, skips a turn while the last one is still
   running, and takes up to 100 files whose `nextTryAt` has passed, oldest first.
   One bad file does not stop the others.
4. After a failure the file waits 5 minutes, then 10, 20 and so on, up to
   6 hours. The app never gives up: it costs four requests a day at most.

The 10 minutes in step 1 keep the job away from files that step 2 is still
deleting. If both do delete the same file, nothing goes wrong: B2 and Bunny
treat a missing file as deleted.

**Files that never got a reference**, such as pages written by a job that then
failed, go on the list when the app decides to drop them, and are then deleted
the same way.

**A file in use must never be on the list.** Every upload and every processing
run makes new keys, so a key is never used again after it was dropped.

## 5. Where it is used

Every place that deletes files today changes to the list, so there is one way
to do it. `deleteQuietly`, `deletePhotoFiles` and `deleteVideoQuietly` go away.

| Place | Files |
|---|---|
| Delete a title | Cover, pages, originals, photos, video |
| Delete a chapter | Pages and originals. Now also under the title lock, 8 at a time instead of all at once |
| Delete a photo, fill an album again | Photo files and originals |
| Replace a cover or a video | The old cover, the old video, an unused new video |
| Take off "Only me" | The private files, or the public copies if it did not work |
| Processing chapters and photos, video covers | Originals and old pages after success, new files after a failure |
| Videos nobody uploaded a file for | The empty video on Bunny |

## 6. What the owner sees

- Deleting answers as soon as the rows are gone, also for a big album or comic.
- When files have been on the list for more than an hour, the admin home shows
  one line: "12 deleted files are still in storage. The site keeps trying to
  remove them." Normally nothing is shown. There is no button, because the owner
  has nothing to do except check the B2 and Bunny keys if the line stays.
- Each failure is still logged with the store, the key and the number of tries.

## 7. Limits

- **CDN copies:** public images may be cached for up to a year. Someone who
  saved the exact address of a deleted page may still open it from the CDN until
  the CDN drops it. The site itself no longer shows it. Images of "Only me"
  titles were never public.
- **Hidden versions on B2:** a deleted file stays as a hidden version for about
  one more day, until the lifecycle rule removes it (`docs/b2-setup.md`).
- **Server stops during processing:** files that a job wrote just before the
  server stopped are not on any list, so they stay. The same is true today. It
  needs a restart in the middle of a conversion.
- **Uploads still running:** an original that arrives after its title was
  deleted stays in `uploads/` until the lifecycle rule removes it after 7 days.
- **Old leftovers:** files that failed before this phase are only in the logs.

## 8. Parts

| Part | Job |
|---|---|
| `prisma/schema.prisma` and a migration | The table and the `store` type |
| `src/server/jobs/deletions.ts` (new) | Write files on the list, delete them, retry those that are due, count old ones |
| `src/server/jobs/video-sync.ts` | Its timer becomes a shared helper for both periodic jobs |
| `src/instrumentation.ts` | Starts the retry job with the server |
| `src/server/admin/{titles,chapters,photos,videos,release}.ts` | Use the list; `deleteTitle` accepts chapters |
| `src/server/jobs/{chapter-processor,photo-processor,video-cover}.ts` | Use the list |
| `src/app/admin/page.tsx`, `src/app/admin/titles/[id]/page.tsx`, `src/messages/en.ts` | The line on the admin home and the new question |
| `test/clean-database.ts` | Empties the new table |

No new package and no new environment variable. The migration only adds a table,
so the previous version of the app still works with the new database.

## 9. Tests

**Database tests**
- A comic with chapters that are ready, failed and being processed: the rows go,
  every file goes, and the files of another comic stay.
- The same for an "Only me" comic, whose files are in the private bucket.
- A chapter job that is running while its comic is deleted leaves no files.
- Storage fails: the rows are gone, the files are on the list, and a later run
  removes them and empties the list. The same for a Bunny video.
- A restart after the transaction and before the deletion: the job removes the
  files after 10 minutes, not earlier.
- One file that always fails does not stop the others, and its waits grow to
  6 hours.
- If the transaction fails, the list stays empty and no file is deleted.
- Every place in section 5 leaves an empty list after success.

**End to end, over three widths**
- The owner deletes a comic with chapters: the question names the number, "Cancel"
  keeps the comic, "OK" removes it, and its address answers "not found".
- The admin home shows the line for old entries and nothing otherwise.

**Not testable here:** a real failure at B2 or Bunny. The tests use the local
drivers and made-up failures.
