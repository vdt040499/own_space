# Reviewing album photos in admin

Status: approach A and the rest of this proposal approved by the owner on
2026-12-26.

## 1. What and why

Before publishing an album, the owner wants to look at each photo in full size
and fix what is wrong on the spot. Today the edit page only shows small tiles,
and a photo in the wrong album has to be deleted and uploaded again.

**Goals**
- Open any processed photo full screen on the album's edit page and go through
  the photos one by one, on a phone or a computer.
- Move a photo to another album, make it the cover or delete it without leaving
  the full-screen view.

**Not in this phase:** a saved "reviewed" mark per photo, moving several photos
at once, creating an album from the list of albums, undo. A photo moved by
mistake can be moved back from the other album.

## 2. Approaches

| Approach | Trade-off | Result |
|---|---|---|
| A. Reuse the readers' viewer and add admin buttons | Swipe, zoom, keys and focus handling already work. No new dependency | Chosen |
| B. A separate review screen for admin | Free layout, but swipe and zoom must be built again | Not chosen |
| C. Only a "Move" button on the small tiles | Quickest, but no full-size view | Not chosen |

## 3. Viewing

- Pressing the picture on a tile opens the photo. Dragging tiles still changes
  their order.
- Only `READY` photos open and take part in the viewer. Photos that are being
  processed or have failed are skipped.
- The address ends in `#photo-5`, as on the reader side, so the phone's Back
  button closes the photo and stays on the edit page. On the edit page the
  number is the tile's number, counting every tile, so it stays the same when
  another photo finishes processing.
- The edit page refreshes itself while photos are processed. This must not
  restart the viewer or change the open photo.

## 4. Buttons in the viewer

A bar at the bottom, large enough for a thumb: **Move to album**, **Use as
cover** and **Delete**. Readers never see it.

- **Use as cover** shows whether the open photo is the cover already.
- **Delete** asks first, like the tile's button.
- After a move or a delete, the next photo is shown. After the last photo in the
  order, the one before it is shown. When no photo is left, the viewer closes.
- A change shows at once and is saved in the background, as on the tiles. If
  saving fails, the photo returns to its place and the reason is shown, also
  while the viewer is open.

## 5. Moving to another album

- The button opens a list of the other albums with name, number of photos and
  status. The album used last on this page visit is first; the rest are newest
  first. With no album to choose, the list says so.
- Only albums of the same kind are listed: an "Only me" album exchanges photos
  with other "Only me" albums, and the rest among themselves (agreed with the
  owner on 2026-12-26, when the import from the desktop app was merged). Their
  images are in different buckets. In an "Only me" album the list says so.
- An album that is already full is shown but cannot be chosen.
- Choosing an unpublished album moves the photo at once. For a published album
  the page asks first, because readers see the photo immediately.
- The photo goes to the end of the other album. A message says "Moved to
  <album>" with a link to that album's edit page.

**Rules on the server** (`movePhoto`, for `ADMIN` only, input checked with Zod)

| Case | Answer |
|---|---|
| Photo or target album does not exist, or the target is not an album | `not_found` |
| Target is the photo's own album | `invalid` |
| Photo is not `READY` | `wrong_status` |
| One album is "Only me" and the other is not | `album_kind` |
| Target already has 300 photos (`MAX_PHOTOS_PER_ALBUM`) | `too_many_photos` |
| Last processed photo of a published album | `last_photo` |

- If the photo was the chosen cover, the old album goes back to its first photo.
  The other album's cover does not change.
- Both albums are locked in one transaction, always in the order of their ids,
  so two moves in opposite directions cannot block each other. The photo is read
  again after locking, in case it was moved or deleted meanwhile.
- Admin pages of both albums and the library are refreshed.

## 6. Data

No migration and no new dependency. A move changes only `Photo.titleId` and
`Photo.position`. The files stay where they are: their keys keep the first
album's id, which is harmless because files are always deleted by the keys saved
on the photo, never by folder.

## 7. Parts

| Part | Job |
|---|---|
| `movePhoto` in `src/server/admin/photos.ts` | The rules above |
| Album list query in the same file | Other albums with photo count and status |
| `movePhotoAction` in `src/app/admin/albums/actions.ts` | Admin check, input check, refresh |
| `PhotoViewer` | Gets an optional place for controls; unchanged for readers |
| New admin review component | The button bar, the album list and the messages |
| `PhotoManager` | Opens the viewer and shares its optimistic changes with it |

The list of albums must appear above the viewer, take the keyboard focus, and
close with Escape without closing the viewer.

## 8. Tests

- **Database tests:** every row of the table in section 5, position at the end,
  cover reset, and two moves in opposite directions at the same time.
- **Unit tests:** which photo is shown after one is removed, and the input
  schema.
- **End to end:** open a photo, go to the next, move one, see it in the other
  album, then publish; moving into a published album asks first; Back closes the
  viewer; a `READER` is refused; the bar and the list fit at 360 px.

**Done when:** all tests pass, and the viewer looks right at 360, 768 and
1280 px. The owner then tries swipe and zoom on their own phone.
