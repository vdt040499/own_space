# Phase 10: Photo Review Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** On an album's edit page the owner opens each photo full screen and moves it to another album, makes it the cover or deletes it from there.

**Architecture:** The readers' `PhotoViewer` gets one optional prop for controls. `PhotoManager` keeps owning the optimistic list of tiles and which tile is open (in the address, through `useOpenPhoto`); a new `PhotoReview` draws the viewer, the button bar and the album list. A move is one transaction that locks both albums and changes `titleId` and `position` of one row.

**Tech Stack:** Next.js 16.5.3, React 19.3, Prisma 7.10.1 with PostgreSQL, Zod 4, Tailwind 4, yet-another-react-lightbox 3.33.2, Vitest 5, Playwright 1.66.

**Spec:** `docs/superpowers/specs/2026-12-26-photo-review-design.md`

## Global Constraints

- No migration, no new dependency, no change to stored files. No inline styles: Tailwind only.
- All UI text is English and lives in `src/messages/en.ts`.
- Action input is checked with a Zod schema from `src/lib/admin-schemas.ts`. `src/app/admin/**/actions.ts` exports only `adminAction(…)` constants (`test/require-auth.test.ts`).
- The reader side does not change: `PhotoViewer` without `controls` behaves as today.
- Only `READY` photos open in the viewer. `#photo-5` is tile 5, counting every tile.
- An album holds at most 300 photos (`MAX_PHOTOS_PER_ALBUM`). A published album keeps at least one processed photo.
- Commit after each task on the branch `phase-10-photo-review`. Do not push.

## Things that are easy to get wrong

1. **The viewer resets when `slides` is a new array.** The page refreshes every 2 seconds while photos are processed, so the array must stay the same while its content is the same.
2. **React events bubble out of our controls into the viewer.** A press would start a swipe and a key in the album list would change the photo. Stop `pointerdown` and `wheel` on the bar; on the album list stop `keydown` too. The bar lets keys through, so the arrow keys and Escape keep working after pressing a button.
3. **The viewer's CSS is not in a layer**, so it beats Tailwind classes unless they are marked important (`pb-16!`). In `[&_.yarl\_\_slide]` the underscores are escaped, or Tailwind reads them as spaces.
4. **The viewer sits at z-index 9999.** The album list is a native `<dialog>` opened with `showModal()`: it is always on top, keeps the focus, closes with Escape and gives the focus back.
5. **An `<a>` and not a `<button>` around the tile's picture:** a button can stop the drag of its tile in Firefox.
6. **Changing the address during a save makes Next.js drop the page data that comes with the action's answer** (`dispatchAction` in `app-router-instance.js`) and refresh a moment later. Going to the next photo changes the address. The action itself still succeeds, but its optimistic change ends before the new data is there, so a moved photo would come back for a moment. `PhotoManager` therefore remembers the photos that have left (`gone`) until the server's list agrees.

## Files

| File | Change |
|---|---|
| `src/lib/admin-schemas.ts` | `movePhotoInput` |
| `src/lib/photo-review.ts`, `photo-review.test.ts` | New: `AlbumChoice`, `tileAfterRemoval` |
| `src/server/admin/photos.ts`, `photos.db.test.ts` | `movePhoto`, `listOtherAlbums` |
| `src/app/admin/albums/actions.ts` | `movePhotoAction` |
| `src/components/photo-viewer.tsx` | Optional `controls` |
| `src/components/admin/photo-review.tsx` | New: viewer with the button bar |
| `src/components/admin/album-picker.tsx` | New: the list of albums |
| `src/components/admin/photo-message.tsx` | New: error or "Moved to …" |
| `src/components/admin/photo-manager.tsx` | Opens photos; shares its changes with the viewer |
| `src/components/admin/photos-section.tsx` | Passes the large files, albums and actions |
| `src/app/admin/titles/[id]/page.tsx` | Loads the other albums |
| `src/messages/en.ts` | New texts |
| `e2e/admin-albums.spec.ts` | Three new tests |
| `PLAN.md` | Phase 10 |

---

### Task 1: Move a photo on the server

**Files:**
- Create: `src/lib/photo-review.ts`
- Modify: `src/lib/admin-schemas.ts`, `src/server/admin/photos.ts`, `src/app/admin/albums/actions.ts`
- Test: `src/server/admin/photos.db.test.ts`, `src/lib/admin-schemas.test.ts`

**Interfaces:**
- Produces: `AlbumChoice = { id: string; name: string; published: boolean; photoCount: number }`
- Produces: `movePhoto({ id, titleId }: MovePhotoInput, db): Promise<ActionResult<{ fromId: string }>>`, where `titleId` is the target album
- Produces: `listOtherAlbums(titleId: string, db): Promise<AlbumChoice[]>`, newest first
- Produces: `movePhotoAction(input: unknown)`

- [ ] **Step 1: Write the failing tests.** Add `listOtherAlbums` and `movePhoto` to the import from `./photos` in `photos.db.test.ts`, then append:

```ts
describe("movePhoto", () => {
  const move = (id: string, titleId: string) => movePhoto({ id, titleId }, db);
  const coverOf = async (id: string) =>
    (await db.title.findUniqueOrThrow({ where: { id } })).coverKey;

  /** Album `from` with p1, p2, … and an album `to` with one photo. */
  async function twoAlbums(count: number, from: object = {}) {
    const source = await makeAlbum(from);
    const target = await makeAlbum({ name: "B", slug: "b" });
    await addReady(source.id, count);
    await db.photo.create({
      data: { id: "theirs", titleId: target.id, position: 7 },
    });
    return { source, target };
  }

  it("puts the photo at the end of the other album and keeps its files", async () => {
    const { source, target } = await twoAlbums(3);
    expect(await move("p2", target.id)).toEqual({
      ok: true,
      data: { fromId: source.id },
    });
    expect(await order(source.id)).toEqual(["p1", "p3"]);
    expect(await order(target.id)).toEqual(["theirs", "p2"]);
    expect(
      await db.photo.findUniqueOrThrow({ where: { id: "p2" } }),
    ).toMatchObject({
      position: 8,
      status: "READY",
      imageKey: "albums/p2-l",
      thumbKey: "albums/p2-t",
    });
    expect(await storage.head("public", "albums/p2-l")).not.toBeNull();
  });

  it("forgets the old album's cover when the cover moves, and only then", async () => {
    const { source, target } = await twoAlbums(3, { coverKey: "albums/p2-t" });
    await db.title.update({
      where: { id: target.id },
      data: { coverKey: "albums/own" },
    });
    await move("p1", target.id);
    expect(await coverOf(source.id)).toBe("albums/p2-t");
    await move("p2", target.id);
    expect(await coverOf(source.id)).toBeNull();
    expect(await coverOf(target.id)).toBe("albums/own");
  });

  it("keeps the last processed photo of a published album", async () => {
    const { source, target } = await twoAlbums(2, PUBLISHED);
    await db.photo.create({
      data: { id: "new", titleId: source.id, position: 9 },
    });
    expect((await move("p1", target.id)).ok).toBe(true);
    expect(await move("p2", target.id)).toEqual({
      ok: false,
      error: "last_photo",
    });
    expect(await order(source.id)).toEqual(["p2", "new"]);
  });

  it("empties an album that is not published", async () => {
    const { source, target } = await twoAlbums(1);
    expect((await move("p1", target.id)).ok).toBe(true);
    expect(await order(source.id)).toEqual([]);
  });

  it("refuses a missing photo, a missing album and a comic", async () => {
    const { source, target } = await twoAlbums(1);
    const comic = await db.title.create({
      data: { type: "COMIC", name: "C", slug: "c" },
    });
    const refused = { ok: false, error: "not_found" };
    expect(await move("missing", target.id)).toEqual(refused);
    expect(await move("p1", "missing")).toEqual(refused);
    expect(await move("p1", comic.id)).toEqual(refused);
    expect(await order(source.id)).toEqual(["p1"]);
  });

  it("refuses the photo's own album", async () => {
    const { source } = await twoAlbums(1);
    expect(await move("p1", source.id)).toMatchObject({
      ok: false,
      error: "invalid",
    });
  });

  it("refuses a photo that is not processed", async () => {
    const { source } = await twoAlbums(1);
    expect(await move("theirs", source.id)).toEqual({
      ok: false,
      error: "wrong_status",
    });
  });

  it("fills an album up to the limit and no further", async () => {
    const { target } = await twoAlbums(2);
    await db.photo.createMany({
      data: Array.from({ length: MAX_PHOTOS_PER_ALBUM - 2 }, (_, i) => ({
        titleId: target.id,
        position: i + 10,
      })),
    });
    expect((await move("p1", target.id)).ok).toBe(true);
    expect(await move("p2", target.id)).toEqual({
      ok: false,
      error: "too_many_photos",
    });
  });

  it("allows moves in both directions at the same time", async () => {
    const source = await makeAlbum();
    const target = await makeAlbum({ name: "B", slug: "b" });
    await addReady(source.id, 6);
    await db.photo.updateMany({
      where: { id: { in: ["p4", "p5", "p6"] } },
      data: { titleId: target.id },
    });
    const results = await Promise.all([
      move("p1", target.id),
      move("p4", source.id),
      move("p2", target.id),
      move("p5", source.id),
    ]);
    expect(results.every((result) => result.ok)).toBe(true);
    expect((await order(source.id)).sort()).toEqual(["p3", "p4", "p5"]);
    expect((await order(target.id)).sort()).toEqual(["p1", "p2", "p6"]);
    const positions = await db.photo.findMany({
      where: { titleId: target.id },
      select: { position: true },
    });
    expect(new Set(positions.map((p) => p.position)).size).toBe(3);
  });
});

describe("listOtherAlbums", () => {
  it("lists the other albums, newest first, with every photo counted", async () => {
    const day = (n: number) => new Date(Date.UTC(2026, 0, n));
    const own = await makeAlbum({ createdAt: day(1) });
    const old = await makeAlbum({
      name: "Old",
      slug: "old",
      createdAt: day(2),
      ...PUBLISHED,
    });
    const recent = await makeAlbum({
      name: "Recent",
      slug: "recent",
      createdAt: day(3),
    });
    await db.title.create({ data: { type: "COMIC", name: "C", slug: "c" } });
    await addReady(old.id, 1);
    await db.photo.create({ data: { titleId: old.id, position: 2 } });
    expect(await listOtherAlbums(own.id, db)).toEqual([
      { id: recent.id, name: "Recent", published: false, photoCount: 0 },
      { id: old.id, name: "Old", published: true, photoCount: 2 },
    ]);
  });
});
```

In `src/lib/admin-schemas.test.ts` add `movePhotoInput` to the import and append:

```ts
describe("movePhotoInput", () => {
  it("needs a photo and an album", () => {
    const input = { id: "p1", titleId: "a1" };
    expect(movePhotoInput.parse(input)).toEqual(input);
    for (const bad of [{ id: "p1" }, { ...input, titleId: "" }, { ...input, id: 1 }]) {
      expect(movePhotoInput.safeParse(bad).success).toBe(false);
    }
  });
});
```

- [ ] **Step 2:** Run `pnpm test:db src/server/admin/photos.db.test.ts` and `pnpm test src/lib/admin-schemas.test.ts`. Expected: FAIL, the new names do not exist.

- [ ] **Step 3: Add the type and the schema.** Create `src/lib/photo-review.ts`:

```ts
/** An album that a photo can be moved to. */
export type AlbumChoice = {
  id: string;
  name: string;
  published: boolean;
  /** Photos in any status: all of them count towards the limit. */
  photoCount: number;
};
```

Append to `src/lib/admin-schemas.ts`:

```ts
export const movePhotoInput = z.object({
  id: z.string().min(1),
  /** The album the photo goes to. */
  titleId: z.string().min(1),
});
export type MovePhotoInput = z.output<typeof movePhotoInput>;
```

- [ ] **Step 4: Share the rules that a delete and a move have in common.** In `src/server/admin/photos.ts`, add `MovePhotoInput` to the type import from `@/lib/admin-schemas` and `import type { AlbumChoice } from "@/lib/photo-review";`. Below `countPhotos` add:

```ts
/** The position behind the album's last photo. Lock the album first. */
async function nextPosition(
  titleId: string,
  tx: Prisma.TransactionClient,
): Promise<number> {
  const last = await tx.photo.aggregate({
    where: { titleId },
    _max: { position: true },
  });
  return (last._max.position ?? 0) + 1;
}

type PhotoWithAlbum = Prisma.PhotoGetPayload<{ include: { title: true } }>;

/** True when readers would find a published album empty without this photo. */
async function isLastForReaders(
  { title, titleId, status }: PhotoWithAlbum,
  tx: Prisma.TransactionClient,
): Promise<boolean> {
  if (title.status !== "PUBLISHED" || status !== "READY") return false;
  const ready = await tx.photo.count({
    where: { titleId, ...readyPhotos.where },
  });
  return ready === 1;
}

/** The album goes back to its first photo if this one was the chosen cover. */
async function forgetCover(
  { title, titleId, thumbKey }: PhotoWithAlbum,
  tx: Prisma.TransactionClient,
): Promise<void> {
  if (title.coverKey === null || title.coverKey !== thumbKey) return;
  await tx.title.update({ where: { id: titleId }, data: { coverKey: null } });
}
```

In `addPhotos`, replace the `last` query and `const start = …` with `const start = await nextPosition(titleId, tx);`. In `withLockedPhoto`, type `photo` as `PhotoWithAlbum`. The callback in `deletePhoto` becomes:

```ts
  const result = await withLockedPhoto(id, db, async (photo, tx) => {
    if (await isLastForReaders(photo, tx)) {
      return { ok: false, error: "last_photo" };
    }
    await tx.photo.delete({ where: { id } });
    await forgetCover(photo, tx);
    return { ok: true, data: photo };
  });
```

- [ ] **Step 5: Implement the move and the list.** Add below `setCoverPhoto`:

```ts
/**
 * Moves a processed photo to the end of another album. Its files stay where
 * they are: they are always found by the keys saved on the photo.
 */
export async function movePhoto(
  { id, titleId: targetId }: MovePhotoInput,
  db: PrismaClient,
): Promise<ActionResult<{ fromId: string }>> {
  return db.$transaction(async (tx) => {
    const found = await tx.photo.findUnique({
      where: { id },
      select: { titleId: true },
    });
    if (!found) return { ok: false, error: "not_found" };
    const fromId = found.titleId;
    if (fromId === targetId) {
      return {
        ok: false,
        error: "invalid",
        fieldErrors: { titleId: "invalid" },
      };
    }
    // Always in the same order, or two opposite moves would wait for each other.
    for (const albumId of [fromId, targetId].sort()) {
      await lockTitle(tx, albumId);
    }
    const photo = await tx.photo.findUnique({
      where: { id },
      include: { title: true },
    });
    // Deleted or moved while this request waited for the locks.
    if (photo?.titleId !== fromId) return { ok: false, error: "not_found" };
    if (photo.status !== "READY") return { ok: false, error: "wrong_status" };
    const count = await countPhotos(targetId, tx);
    if (count === null) return { ok: false, error: "not_found" };
    if (count >= MAX_PHOTOS_PER_ALBUM) {
      return { ok: false, error: "too_many_photos" };
    }
    if (await isLastForReaders(photo, tx)) {
      return { ok: false, error: "last_photo" };
    }
    await tx.photo.update({
      where: { id },
      data: { titleId: targetId, position: await nextPosition(targetId, tx) },
    });
    await forgetCover(photo, tx);
    return { ok: true, data: { fromId } };
  });
}

/** The albums a photo of this album can go to, newest first. */
export async function listOtherAlbums(
  titleId: string,
  db: PrismaClient,
): Promise<AlbumChoice[]> {
  const albums = await db.title.findMany({
    where: { type: "ALBUM", id: { not: titleId } },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: {
      id: true,
      name: true,
      status: true,
      _count: { select: { photos: true } },
    },
  });
  return albums.map(({ id, name, status, _count }) => ({
    id,
    name,
    published: status === "PUBLISHED",
    photoCount: _count.photos,
  }));
}
```

- [ ] **Step 6: Add the action.** In `src/app/admin/albums/actions.ts` import `movePhotoInput` and `movePhoto`, and append:

```ts
export const movePhotoAction = adminAction(movePhotoInput, async (input) => {
  const result = await movePhoto(input, db);
  if (result.ok) {
    refreshAlbum(result.data.fromId);
    refreshAlbum(input.titleId);
  }
  return result;
});
```

- [ ] **Step 7:** Run `pnpm test:db src/server/admin/photos.db.test.ts`, then `pnpm check`. Expected: PASS, with the old `deletePhoto` and `addPhotos` tests unchanged.
- [ ] **Step 8:** Commit `feat(admin): move a photo to another album on the server`.

---

### Task 2: Look through the photos full screen

**Files:**
- Create: `src/lib/photo-review.test.ts`, `src/components/admin/photo-review.tsx`, `src/components/admin/photo-message.tsx`
- Modify: `src/lib/photo-review.ts`, `src/components/photo-viewer.tsx`, `src/components/admin/photo-manager.tsx`, `src/components/admin/photos-section.tsx`, `src/app/admin/titles/[id]/page.tsx`, `src/messages/en.ts`

**Interfaces:**
- Consumes: `useOpenPhoto(count)`, `photoHash(index)`, `AlbumPhoto`, `AlbumChoice`
- Produces: `tileAfterRemoval(viewable: readonly boolean[], removed: number): number | null`
- Produces: `PhotoViewer` prop `controls?: ReactNode`
- Produces: `ManagedPhoto.file: AlbumPhoto | null`, which replaces `thumbUrl`
- Produces: `PhotoMessage({ error: string | null, moved: AlbumChoice | null })`

- [ ] **Step 1: Write the failing test** `src/lib/photo-review.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { tileAfterRemoval } from "./photo-review";

describe("tileAfterRemoval", () => {
  it.each([
    ["the next photo, which took the free place", [true, true, true], 1, 1],
    ["the one before after the last photo", [true, true], 2, 1],
    ["the next photo that can be opened", [true, false, false, true], 1, 3],
    ["an earlier photo when none follows", [true, false, false], 1, 0],
  ])("shows %s", (_, viewable, removed, expected) => {
    expect(tileAfterRemoval(viewable, removed)).toBe(expected);
  });

  it("shows nothing when no photo can be opened", () => {
    expect(tileAfterRemoval([], 0)).toBeNull();
    expect(tileAfterRemoval([false, false], 1)).toBeNull();
  });
});
```

- [ ] **Step 2:** Run `pnpm test src/lib/photo-review.test.ts`. Expected: FAIL, `tileAfterRemoval` is not a function.

- [ ] **Step 3: Implement it** in `src/lib/photo-review.ts`:

```ts
/**
 * The tile to open after the open one has left the album: the next photo, or
 * the one before when it was the last.
 *
 * @param viewable - For each tile that is left, whether it can be opened.
 * @param removed - Where the photo was, from 0.
 * @returns `null` when no photo is left to look at.
 */
export function tileAfterRemoval(
  viewable: readonly boolean[],
  removed: number,
): number | null {
  const next = viewable.indexOf(true, removed);
  const tile = next >= 0 ? next : viewable.lastIndexOf(true, removed);
  return tile >= 0 ? tile : null;
}
```

Run the test again. Expected: PASS.

- [ ] **Step 4: Texts.** In `src/messages/en.ts`, inside `admin.photos` after `delete`:

```ts
      open: "Open",
      review: {
        actions: "Photo actions",
      },
```

- [ ] **Step 5: Give the viewer a place for controls.** In `src/components/photo-viewer.tsx` add `import type { ReactNode } from "react"` to the React import, and:

```tsx
/** Height of the controls. The photo ends above them. */
const CONTROLS_CLASS = String.raw`[&_.yarl\_\_slide]:pb-16!`;
```

Add to the props `controls` with the type and comment below, and replace the `render` prop:

```tsx
  /** Buttons over the bottom edge, 4rem high. Readers have none. */
  controls?: ReactNode;
```

```tsx
      className={controls ? CONTROLS_CLASS : undefined}
      render={{
        ...(single ? { buttonPrev: noButton, buttonNext: noButton } : {}),
        ...(controls ? { controls: () => controls } : {}),
      }}
```

- [ ] **Step 6: The message.** Create `src/components/admin/photo-message.tsx`:

```tsx
import Link from "next/link";
import { ERROR_CLASS } from "@/components/form-styles";
import type { AlbumChoice } from "@/lib/photo-review";
import { routes } from "@/lib/routes";
import { messages } from "@/messages/en";

/** What came of the last change: why it failed, or where a photo went. */
export function PhotoMessage({
  error,
  moved,
}: {
  error: string | null;
  moved: AlbumChoice | null;
}) {
  if (error) {
    return (
      <p role="alert" className={ERROR_CLASS}>
        {error}
      </p>
    );
  }
  if (!moved) return null;
  return (
    <p role="status" className="text-sm">
      {messages.admin.photos.review.moved}{" "}
      <Link
        href={routes.admin.title(moved.id)}
        className="font-medium break-words underline underline-offset-4"
      >
        {moved.name}
      </Link>
    </p>
  );
}
```

Add `moved: "Moved to",` to `review` in the messages.

- [ ] **Step 7: The viewer with its bar.** Create `src/components/admin/photo-review.tsx`:

```tsx
"use client";

import dynamic from "next/dynamic";
import { Star, Trash2, type LucideIcon } from "lucide-react";
import { useMemo, type ReactNode, type SyntheticEvent } from "react";
import type { AlbumPhoto } from "@/lib/catalog-schemas";
import { cn } from "@/lib/utils";
import { messages } from "@/messages/en";
import type { ManagedPhoto } from "./photo-manager";

const PhotoViewer = dynamic(
  () => import("@/components/photo-viewer").then((m) => m.PhotoViewer),
  { ssr: false },
);

const text = messages.admin.photos;

/** The viewer listens around the bar and would take a press for a swipe. */
const stop = (event: SyntheticEvent) => event.stopPropagation();

function BarButton({
  Icon,
  label,
  iconClass,
  ...props
}: {
  Icon: LucideIcon;
  label: string;
  iconClass?: string;
} & React.ComponentProps<"button">) {
  return (
    <button
      type="button"
      className="flex h-16 min-w-0 flex-1 flex-col items-center justify-center gap-1 text-xs text-white/85 -outline-offset-2 hover:text-white focus-visible:outline-2 focus-visible:outline-ring"
      {...props}
    >
      <Icon className={cn("size-5", iconClass)} aria-hidden="true" />
      {label}
    </button>
  );
}

/**
 * The album's processed photos one at a time over the whole screen, with
 * buttons for what the owner may want to change. `PhotoManager` decides which
 * photo is open and makes the changes.
 */
export function PhotoReview({
  albumName,
  photos,
  openTile,
  message,
  onShow,
  onClose,
  onCover,
  onDelete,
}: {
  albumName: string;
  /** Every tile, also those that cannot be opened. */
  photos: readonly ManagedPhoto[];
  /** The open tile, from 0, or `null`. */
  openTile: number | null;
  /** Shown above the buttons. */
  message: ReactNode;
  onShow: (tile: number) => void;
  onClose: () => void;
  onCover: (tile: number) => void;
  onDelete: (tile: number) => void;
}) {
  // The page refreshes while photos are processed. The viewer starts again
  // with every new array, so it gets a new one only when the files change.
  const content = JSON.stringify(photos.flatMap(({ file }) => file ?? []));
  const files = useMemo(() => JSON.parse(content) as AlbumPhoto[], [content]);
  const tiles = photos.flatMap(({ file }, tile) => (file ? [tile] : []));
  const slide = openTile === null ? -1 : tiles.indexOf(openTile);
  const tile = slide >= 0 ? openTile : null;
  const isCover = tile !== null && photos[tile]!.isCover;

  return (
    <PhotoViewer
      albumName={albumName}
      photos={files}
      index={tile === null ? null : slide}
      onShow={(shown) => {
        const next = tiles[shown];
        if (next !== undefined) onShow(next);
      }}
      onClose={onClose}
      controls={
        tile === null ? null : (
          <div
            onPointerDown={stop}
            onWheel={stop}
            className="absolute inset-x-0 bottom-0 bg-black/85"
          >
            <div className="absolute inset-x-0 bottom-full flex justify-center p-2 empty:hidden *:rounded-md *:bg-black/85 *:px-3 *:py-2">
              {message}
            </div>
            <div
              role="group"
              aria-label={text.review.actions}
              className="mx-auto flex max-w-md"
            >
              <BarButton
                Icon={Star}
                iconClass={isCover ? "fill-primary text-primary" : undefined}
                label={text.useAsCover}
                aria-pressed={isCover}
                onClick={() => onCover(tile)}
              />
              <BarButton
                Icon={Trash2}
                label={text.delete}
                onClick={() => onDelete(tile)}
              />
            </div>
          </div>
        )
      }
    />
  );
}
```

`empty:hidden` works because `PhotoMessage` renders nothing when there is nothing to say.

- [ ] **Step 8: Open photos from the tiles.** In `src/components/admin/photo-manager.tsx`:
  - Replace `thumbUrl` in `ManagedPhoto`:

```ts
  /** The files to show, once processed. */
  file: AlbumPhoto | null;
```

  - Add imports: `useOpenPhoto` from `@/components/use-open-photo`, `type AlbumPhoto` from `@/lib/catalog-schemas`, `imageUrl` from `@/lib/image-url`, `photoHash` from `@/lib/photo-hash`, `tileAfterRemoval` and `type AlbumChoice` from `@/lib/photo-review`, `PhotoMessage` from `./photo-message`, `PhotoReview` from `./photo-review`. Remove the `ERROR_CLASS` import.
  - Add the prop `albumName: string` and this state. The first four statements replace `useOptimistic(photos)`:

```tsx
  // Photos that were moved or deleted, until the server's list agrees. That
  // list comes late when the address changes during a save, because Next.js
  // then drops the page data of the action and refreshes afterwards.
  const [gone, setGone] = useState<readonly string[]>([]);
  if (gone.length > 0 && !photos.some(({ id }) => gone.includes(id))) {
    setGone([]);
  }
  const present = photos.filter(({ id }) => !gone.includes(id));
  const [shown, setShown] = useOptimistic(present);
  const [moved, setMoved] = useState<AlbumChoice | null>(null);
  const { index: openTile, open, show, close } = useOpenPhoto(shown.length);
```

  - Replace `save` and add the changes that the tiles and the viewer share, below `move`:

```tsx
  /** Shows `next` right away, then saves. */
  function save(
    next: ManagedPhoto[],
    action: Action,
    input: unknown,
    onSaved?: () => void,
  ): void {
    setError(null);
    setMoved(null);
    startTransition(async () => {
      setShown(next);
      const result = await action(input).catch(() => null);
      if (result?.ok) onSaved?.();
      else setError(messages.admin.errors[result?.error ?? "unexpected"]);
    });
  }
```

```tsx
  function chooseCover(tile: number): void {
    const { id } = shown[tile]!;
    const next = shown.map((p) => ({ ...p, isCover: p.id === id }));
    save(next, coverAction, { id });
  }

  /** Takes a photo out of the album; an open viewer goes on to the next one. */
  function takeOut(
    tile: number,
    action: Action,
    input: unknown,
    onSaved?: () => void,
  ): void {
    const { id } = shown[tile]!;
    const next = shown.filter((_, i) => i !== tile);
    if (openTile !== null) {
      const viewable = next.map(({ file }) => file !== null);
      const following = tileAfterRemoval(viewable, tile);
      if (following === null) close();
      else show(following);
    }
    save(next, action, input, () => {
      setGone((ids) => [...ids, id]);
      onSaved?.();
    });
  }

  function remove(tile: number): void {
    if (!window.confirm(text.confirmDelete)) return;
    takeOut(tile, deleteAction, { id: shown[tile]!.id });
  }
```

  - The message must stay when the album becomes empty, so the early return goes away. The new outer markup, with the `<ol>` unchanged inside:

```tsx
  const message = <PhotoMessage error={error} moved={moved} />;

  return (
    <div className="flex flex-col gap-3">
      {message}
      {shown.length === 0 ? (
        <EmptyState message={text.empty} />
      ) : (
        <>
          <p className="text-sm text-muted-foreground">{text.orderHint}</p>
          {/* the <ol> of tiles */}
        </>
      )}
      <PhotoReview
        albumName={albumName}
        photos={shown}
        openTile={openTile}
        message={message}
        onShow={show}
        onClose={close}
        onCover={chooseCover}
        onDelete={remove}
      />
    </div>
  );
```

  - In a tile, `const { id, file, isCover } = photo;`, and the picture becomes a link. An `<a>` that is not draggable itself lets its tile be dragged:

```tsx
                {file ? (
                  <a
                    href={photoHash(index)}
                    draggable={false}
                    aria-label={`${text.open}: ${name}`}
                    onClick={(event) => {
                      // Leave "open in a new tab" to the browser.
                      if (event.metaKey || event.ctrlKey || event.shiftKey) {
                        return;
                      }
                      event.preventDefault();
                      open(index);
                    }}
                    className="absolute inset-0 -outline-offset-2"
                  >
                    {/* Out of the flow, or a portrait photo would stretch the
                        box. Already a small file on the CDN; see TitleCover. */}
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={imageUrl(file.thumbKey)}
                      alt=""
                      loading="lazy"
                      decoding="async"
                      draggable={false}
                      className="size-full object-contain p-1"
                    />
                  </a>
                ) : photo.error ? (
```

  - Add `pointer-events-none` to the `<span>` with the number and "Cover". The star button uses `disabled={!file}` and `onClick={() => chooseCover(index)}`; the delete button uses `onClick={() => remove(index)}`.

- [ ] **Step 9: Pass the files.** In `src/components/admin/photos-section.tsx` add `imageKey: string | null; width: number | null; height: number | null;` to `StoredPhoto`, the prop `albumName: string`, pass `albumName={albumName}` on, remove the `imageUrl` import, and map:

```tsx
        photos={photos.map((photo) => {
          const { id, status, error, sourceKey } = photo;
          const { imageKey, thumbKey, width, height } = photo;
          const ready = status === "READY" && imageKey && thumbKey;
          return {
            id,
            file:
              ready && width && height
                ? { id, imageKey, thumbKey, width, height }
                : null,
            isCover: thumbKey !== null && thumbKey === coverKey,
            error:
              status === "FAILED"
                ? (parseProcessingError(error)?.code ?? "unknown")
                : null,
            canRetry: sourceKey !== null,
          };
        })}
```

In `src/app/admin/titles/[id]/page.tsx` add `albumName={title.name}` to `PhotosSection`.

- [ ] **Step 10: Look at it** with `pnpm dev`, in an album with several photos at 1280 and 360 px: the whole photo is above the bar, arrow keys work after pressing the star, a deleted photo gives way to the next one, Back closes the photo, dragging a tile still changes the order, and the reader's album page has no bar. If the photo runs under the bar, inspect the padding of `.yarl__slide` first.
- [ ] **Step 11:** Run `pnpm check`. Expected: PASS. Commit `feat(admin): look through an album's photos full screen`.

---

### Task 3: Move a photo from the viewer

**Files:**
- Create: `src/components/admin/album-picker.tsx`
- Modify: `src/components/admin/photo-review.tsx`, `src/components/admin/photo-manager.tsx`, `src/components/admin/photos-section.tsx`, `src/app/admin/titles/[id]/page.tsx`, `src/messages/en.ts`

**Interfaces:**
- Consumes: `movePhotoAction`, `listOtherAlbums`, `AlbumChoice`, `takeOut` and `setMoved` in `PhotoManager`
- Produces: `AlbumPicker({ ref, albums, onPick })`; the parent opens it with `ref.current?.showModal()`

- [ ] **Step 1: Texts.** `review` in `src/messages/en.ts` becomes:

```ts
      review: {
        actions: "Photo actions",
        move: "Move to album",
        choose: "Move to which album?",
        noOtherAlbum: "There is no other album yet.",
        full: "Full",
        cancel: "Cancel",
        confirmPublished:
          "This album is published, so readers will see the photo right away. Move it?",
        moved: "Moved to",
      },
```

- [ ] **Step 2: The list of albums.** Create `src/components/admin/album-picker.tsx`:

```tsx
"use client";

import { useId, type RefObject, type SyntheticEvent } from "react";
import { EmptyState } from "@/components/empty-state";
import { Button } from "@/components/ui/button";
import { countLabel } from "@/lib/count-label";
import { MAX_PHOTOS_PER_ALBUM } from "@/lib/image-limits";
import type { AlbumChoice } from "@/lib/photo-review";
import { messages } from "@/messages/en";
import { StatusBadge } from "./status-badge";

const text = messages.admin.photos.review;

/** Presses and keys in here must not reach the viewer behind the list. */
const stop = (event: SyntheticEvent) => event.stopPropagation();

/**
 * Asks which album a photo goes to. A native dialog, because it always lies
 * above the full-screen viewer, keeps the focus and closes with Escape.
 */
export function AlbumPicker({
  ref,
  albums,
  onPick,
}: {
  /** Open it with `showModal()`. */
  ref: RefObject<HTMLDialogElement | null>;
  albums: readonly AlbumChoice[];
  onPick: (album: AlbumChoice) => void;
}) {
  const headingId = useId();
  const close = () => ref.current?.close();

  return (
    <dialog
      ref={ref}
      aria-labelledby={headingId}
      onPointerDown={stop}
      onKeyDown={stop}
      onWheel={stop}
      onClick={(event) => {
        // The dialog itself is only hit outside its content.
        if (event.target === event.currentTarget) close();
      }}
      className="mt-auto max-h-[75dvh] w-full max-w-none overflow-hidden rounded-t-xl border border-border bg-popover text-popover-foreground backdrop:bg-black/60 sm:m-auto sm:max-w-md sm:rounded-xl"
    >
      <div className="flex max-h-[75dvh] flex-col">
        <h2 id={headingId} className="p-4 font-heading text-base font-medium">
          {text.choose}
        </h2>
        {albums.length === 0 ? (
          <EmptyState message={text.noOtherAlbum} />
        ) : (
          <ul className="min-h-0 divide-y divide-border overflow-y-auto overscroll-contain border-y border-border">
            {albums.map((album) => {
              const full = album.photoCount >= MAX_PHOTOS_PER_ALBUM;
              return (
                <li key={album.id}>
                  <button
                    type="button"
                    disabled={full}
                    onClick={() => {
                      if (
                        album.published &&
                        !window.confirm(text.confirmPublished)
                      ) {
                        return;
                      }
                      close();
                      onPick(album);
                    }}
                    className="flex min-h-14 w-full items-center gap-3 px-4 py-2 text-left -outline-offset-2 hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">
                        {album.name}
                      </span>
                      <span className="block text-xs text-muted-foreground">
                        {countLabel(album.photoCount, messages.title.photoCount)}
                        {full ? ` · ${text.full}` : null}
                      </span>
                    </span>
                    <StatusBadge
                      status={album.published ? "PUBLISHED" : "DRAFT"}
                    />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        <Button
          type="button"
          variant="ghost"
          size="lg"
          onClick={close}
          className="m-2"
        >
          {text.cancel}
        </Button>
      </div>
    </dialog>
  );
}
```

- [ ] **Step 3: Put it in the bar.** In `src/components/admin/photo-review.tsx`:
  - Import `FolderInput` from `lucide-react`, `useRef` from `react`, `type AlbumChoice` from `@/lib/photo-review` and `AlbumPicker` from `./album-picker`.
  - Add the props `albums: readonly AlbumChoice[]` and `onMove: (tile: number, album: AlbumChoice) => void`, and `const picker = useRef<HTMLDialogElement>(null);`.
  - Before the star button:

```tsx
              <BarButton
                Icon={FolderInput}
                label={text.review.move}
                onClick={() => picker.current?.showModal()}
              />
```

  - After the `role="group"` element, still inside the bar:

```tsx
            <AlbumPicker
              ref={picker}
              albums={albums}
              onPick={(album) => onMove(tile, album)}
            />
```

- [ ] **Step 4: Make the move.** In `src/components/admin/photo-manager.tsx` add the props `albums: AlbumChoice[]` and `moveAction: Action`, and:

```tsx
  /** The album chosen last comes first: wrong photos often share one album. */
  const [lastAlbumId, setLastAlbumId] = useState<string | null>(null);
  const choices = [
    ...albums.filter(({ id }) => id === lastAlbumId),
    ...albums.filter(({ id }) => id !== lastAlbumId),
  ];

  function moveToAlbum(tile: number, album: AlbumChoice): void {
    const input = { id: shown[tile]!.id, titleId: album.id };
    takeOut(tile, moveAction, input, () => {
      setLastAlbumId(album.id);
      setMoved(album);
    });
  }
```

Pass `albums={choices}` and `onMove={moveToAlbum}` to `PhotoReview`.

- [ ] **Step 5: Load the albums.** `PhotosSection` gets the prop `albums: AlbumChoice[]` and passes `albums={albums}` and `moveAction={movePhotoAction}` to `PhotoManager`. In `src/app/admin/titles/[id]/page.tsx` import `listOtherAlbums` from `@/server/admin/photos`. After `if (!title) notFound();`:

```tsx
  const otherAlbums =
    title.type === "ALBUM" ? await listOtherAlbums(title.id, db) : [];
```

and pass `albums={otherAlbums}` to `PhotosSection`.

- [ ] **Step 6: Look at it** with `pnpm dev` at 360 and 1280 px: the list lies above the viewer and scrolls by itself, Escape closes only the list, arrow keys in the list do not change the photo, focus returns to "Move to album", and the album used last is first the next time.
- [ ] **Step 7:** Run `pnpm check`. Expected: PASS. Commit `feat(admin): move photos to another album while reviewing`.

---

### Task 4: Whole flows, documents and the final check

**Files:**
- Modify: `e2e/admin-albums.spec.ts`, `PLAN.md`

- [ ] **Step 1: E2e tests.** Append to `e2e/admin-albums.spec.ts`. The fixtures `1.png`, `2.png` and `3.png` are 1100, 1400 and 1700 px wide, which tells the photos apart.

```ts
const { review } = text;

const viewer = (page: Page, album: string) =>
  page.getByRole("dialog", { name: album, exact: true });
const picker = (page: Page) => page.getByRole("dialog", { name: review.choose });
const barButton = (page: Page, name: string) =>
  page
    .getByRole("group", { name: review.actions })
    .getByRole("button", { name, exact: true });

const openPhoto = (page: Page, number: number) =>
  page
    .getByRole("link", {
      name: `${text.open}: ${messages.album.photo} ${number}`,
      exact: true,
    })
    .click();

/** Waits until the open photo is the one with this width. */
const expectOpen = (page: Page, width: number) =>
  expect(page.locator(".yarl__slide_current img")).toHaveJSProperty(
    "naturalWidth",
    width,
  );

/** Uploads files and waits until they are processed. */
async function addPhotos(page: Page, ...files: string[]) {
  await pick(page, ...files);
  await expect(thumbs(page)).toHaveCount(files.length, {
    timeout: PROCESSING_TIMEOUT_MS,
  });
}

test("a photo in the wrong album is moved while looking through it", async ({
  page,
  browser,
}, testInfo) => {
  const target = await createAlbum(page, "E2E Harbour Lights", testInfo);
  const targetUrl = page.url();
  const source = await createAlbum(page, "E2E Market Morning", testInfo);
  const sourceUrl = page.url();
  await addPhotos(page, "1.png", "2.png", "3.png");

  await openPhoto(page, 1);
  await expectOpen(page, 1100);
  await page.keyboard.press("ArrowRight");
  await expectOpen(page, 1400);
  await expect(page).toHaveURL(`${sourceUrl}#photo-2`);

  // Escape closes the list and not the viewer behind it.
  await barButton(page, review.move).click();
  await expect(picker(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(picker(page)).toBeHidden();
  await expect(viewer(page, source)).toBeVisible();

  await barButton(page, review.move).click();
  await saved(page, () =>
    picker(page).getByRole("button", { name: target }).click(),
  );
  await expectOpen(page, 1700);
  await expect(
    viewer(page, source).getByRole("link", { name: target }),
  ).toBeVisible();

  await saved(page, () => barButton(page, text.useAsCover).click());
  await expect(barButton(page, text.useAsCover)).toHaveAttribute(
    "aria-pressed",
    "true",
  );

  // Back closes the photo and stays in the album.
  await page.goBack();
  await expect(viewer(page, source)).toHaveCount(0);
  await expect(page).toHaveURL(sourceUrl);
  await expect(tiles(page)).toHaveCount(2);

  await page.goto(targetUrl);
  await openPhoto(page, 1);
  await expectOpen(page, 1400);
  await page.keyboard.press("Escape");
  await expect(viewer(page, target)).toHaveCount(0);
  await publish(page);
  await expect(
    page.getByRole("button", { name: admin.unpublish }),
  ).toBeVisible();

  const reader = await browser.newContext({ storageState: READER_STATE });
  const response = await (await reader.newPage()).goto(targetUrl);
  expect(response?.status()).toBe(403);
  await reader.close();
});

test("moving to a published album asks first", async ({ page }, testInfo) => {
  const target = await createAlbum(page, "E2E Open Gallery", testInfo);
  await addPhotos(page, "cover.png");
  await publish(page);
  await expect(
    page.getByRole("button", { name: admin.unpublish }),
  ).toBeVisible();
  const source = await createAlbum(page, "E2E Lone Photo", testInfo);
  await addPhotos(page, "1.png");

  await openPhoto(page, 1);
  await barButton(page, review.move).click();
  const choice = picker(page).getByRole("button", { name: target });
  page.once("dialog", (dialog) => {
    expect(dialog.message()).toBe(review.confirmPublished);
    void dialog.dismiss();
  });
  await choice.click();
  await expect(picker(page)).toBeVisible();
  await expectOpen(page, 1100);

  page.once("dialog", (dialog) => dialog.accept());
  await saved(page, () => choice.click());
  // That was the only photo: the viewer closes and the page says what happened.
  await expect(viewer(page, source)).toHaveCount(0);
  await expect(page.getByText(text.empty)).toBeVisible();
  await expect(page.getByRole("link", { name: target })).toBeVisible();
});

test("photos can be reviewed on a phone, also when saving fails", async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 360, height: 780 });
  const album = await createAlbum(page, "E2E Pocket Review", testInfo);
  await addPhotos(page, "1.png", "2.png", "3.png");
  await openPhoto(page, 1);
  await expectOpen(page, 1100);

  // The whole photo is above the bar, and the bar fits the screen.
  const bar = page.getByRole("group", { name: review.actions });
  const [photoBox, barBox] = [
    await page.locator(".yarl__slide_current img").boundingBox(),
    await bar.boundingBox(),
  ];
  expect(photoBox!.y + photoBox!.height).toBeLessThanOrEqual(barBox!.y + 1);
  expect(barBox!.x + barBox!.width).toBeLessThanOrEqual(360);
  await barButton(page, review.move).click();
  const listBox = await picker(page).boundingBox();
  expect(listBox!.width).toBeLessThanOrEqual(360);
  await picker(page).getByRole("button", { name: review.cancel }).click();

  // The connection is lost: the photo comes back, with the reason.
  page.on("dialog", (dialog) => dialog.accept());
  await page.route("**/admin/titles/**", (route) =>
    route.request().method() === "POST" ? route.abort() : route.continue(),
  );
  await barButton(page, text.delete).click();
  await expect(viewer(page, album).getByRole("alert")).toHaveText(
    admin.errors.unexpected,
  );
  await expectOpen(page, 1100);
  await page.unroute("**/admin/titles/**");

  // A slow connection: going on to the next photo while the delete is being
  // saved must not bring the deleted photo back, not even for a moment.
  await page.route("**/admin/titles/**", async (route) => {
    if (route.request().method() === "POST") {
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
    await route.continue();
  });
  await saved(page, async () => {
    await barButton(page, text.delete).click();
    await expectOpen(page, 1400);
    await page.evaluate(() => {
      const count = () =>
        document.querySelectorAll('[data-testid="photo-tile"]').length;
      const seen = window as unknown as { mostTiles: number };
      seen.mostTiles = count();
      new MutationObserver(() => {
        seen.mostTiles = Math.max(seen.mostTiles, count());
      }).observe(document.body, { childList: true, subtree: true });
    });
    await page.keyboard.press("ArrowRight");
    await expectOpen(page, 1700);
  });
  await page.waitForLoadState("networkidle");
  await expectOpen(page, 1700);
  await expect(tiles(page)).toHaveCount(2);
  expect(
    await page.evaluate(
      () => (window as unknown as { mostTiles: number }).mostTiles,
    ),
  ).toBe(2);
});
```

- [ ] **Step 2:** Run only this file, without the reader tests it normally waits for:

```bash
pnpm exec playwright test auth.setup admin-albums --project=setup --project=admin-content --no-deps --workers=1
```

Expected: PASS, the three older album tests included. If a test fails, find out why before changing it.

- [ ] **Step 3: Look at it.** Screenshots of the viewer, the list of albums and the "Moved to" message at 360, 768 and 1280 px. Check: nothing cut off, the photo is not covered, focus is visible, long album names are shortened.
- [ ] **Step 4: Full check**, one after the other: `pnpm check`, `pnpm test:db`, then the e2e suite in parts with `--workers=2` (see the Phase 9 notes in `PLAN.md`). Report real numbers and any test marked "flaky".
- [ ] **Step 5:** Tick Phase 10 in `PLAN.md` with the real results and the date. Commit `docs: finish phase 10, photo review`. Stop, and wait for the owner. Merging, pushing and deploying are the owner's decision.

**Left for the owner after deploying:** open an album on a real phone, swipe and zoom in the viewer, and move one photo.
