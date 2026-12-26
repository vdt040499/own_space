# Phase 12: Downloads Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Accounts the owner has allowed can download one photo, a whole album as a ZIP file and a video as an MP4 file. The `ADMIN` always can.

**Architecture:** One column, `User.canDownload`, becomes `canDownload` on the session's user, which pages and routes read. Three `GET` routes under `/api/downloads` check login, permission, visibility and an hourly limit, then stream the file: photos from `StorageService` through a small ZIP writer, videos from `VideoService`. The buttons are drawn only when `canDownload` is true.

**Tech Stack:** Next.js 16.5.3, React 19.3, Prisma 7.10.1 with PostgreSQL, Zod 4, Tailwind 4, yet-another-react-lightbox 3.33.2, Vitest 5, Playwright 1.66.

**Spec:** `docs/superpowers/specs/2026-12-26-downloads-design.md`

## Global Constraints

- One migration that only adds a column. No new dependency, no new environment variable.
- The permission is **off** for every existing and new account. The `ADMIN` always may download and has no hourly limit.
- Limits per `READER` account and hour: 10 albums, 300 photos, 30 video requests.
- Order of checks in every route: 401, 403, 404, 429, then 503.
- A photo over 10 MB is an error. A ZIP never silently misses a photo.
- Every answer sends `Cache-Control: private, no-store` and `X-Content-Type-Options: nosniff`; every file also `Content-Disposition: attachment`.
- The Bunny API key is never sent to the CDN, and no Bunny address reaches the browser.
- All UI text is English and lives in `src/messages/en.ts`. All input is checked with Zod schemas from `src/lib`. Tailwind only, no inline styles.
- Commit after each task on the branch `phase-12-downloads`. Do not push, do not deploy.

## Things that are easy to get wrong

1. **Never use `<Link>` for a download.** Next.js prefetches links, which would start downloads and use up the hourly limit. Use a plain `<a>`.
2. **No `download` attribute on the album and video links.** With it, the browser saves a refusal as a file or shows only "failed". Without it a file downloads because of `Content-Disposition`, and a refusal shows its text.
3. **The existing `request()` in the Bunny driver stops after 30 seconds, body included.** A video needs its own fetch, where the limit counts only the time spent waiting for data.
4. **`highWaterMark: 0` on our streams.** Otherwise the stream reads ahead before anyone asks.
5. **`forbidden()` in a route handler answers with an empty page.** The spec wants a short text, so `requireDownloader()` returns a `Response` for a refusal and the route returns it.
6. **`pnpm test:db` and e2e share one database.** Never run them at the same time.
7. **Seed albums have no real files**, so their downloads answer 503 in development. The e2e test uploads its own photos.

## Files

| File | Change |
|---|---|
| `prisma/schema.prisma`, `prisma/migrations/20261226180000_download_permission/` | `User.canDownload` |
| `src/server/auth/session.ts`, `require.ts` | `canDownload` on the user; `requireDownloader()` |
| `src/server/admin/people.ts`, `src/app/admin/people/*`, `src/components/admin/people-manager.tsx` | Turn the permission on and off |
| `src/server/downloads/answers.ts` | New: refusals and file headers |
| `src/server/downloads/zip.ts` | New: ZIP writer and its stream |
| `src/server/downloads/find.ts` | New: what an account may download |
| `src/server/downloads/album-archive.ts` | New: an album's photos as a ZIP stream |
| `src/server/downloads/limits.ts` | New: hourly limits |
| `src/server/downloads/mp4-height.ts` | New: remembers for 5 minutes whether an MP4 exists |
| `src/server/http/idle-limit.ts` | New: a body that gives up when the sender goes silent |
| `src/server/rate-limit/config.ts`, `request-limit.ts` | The three limits; `tooManyRequests` takes a text |
| `src/server/video/types.ts` and both drivers | `mp4Height`, `openMp4` |
| `src/app/api/downloads/{photos/[id],albums/[slug],videos/[slug]}/route.ts` | New: the routes |
| `src/lib/download-names.ts`, `download-schemas.ts`, `image-limits.ts`, `routes.ts` | File names, input, size limit, addresses |
| `src/components/download-link.tsx`, `video-download.tsx` | New: the buttons |
| `photo-viewer.tsx`, `photo-gallery.tsx`, `album-details.tsx`, `video-details.tsx`, `admin/photo-review.tsx`, `admin/photo-manager.tsx`, `admin/photos-section.tsx`, `admin/video-section.tsx` in `src/components`; the three title pages | Show the buttons |
| `src/messages/en.ts` | New texts, Terms sentence |
| `test/fixtures/read-zip.ts`, `test/fixtures/fake-video.ts`, `test/require-auth.test.ts` | Test support |
| `e2e/support/albums.ts`, `e2e/support/people.ts`, `e2e/downloads.spec.ts`, `e2e/admin-downloads.spec.ts`, `playwright.config.ts` | End to end |
| `docs/bunny-setup.md`, `docs/deploy.md`, `CLAUDE.md`, `PLAN.md` | Documentation |

Every command below needs the right Node first:

```bash
export PATH="$HOME/.nvm/versions/node/v26.15.1/bin:$PATH"
```

---

### Task 1: The permission

**Files:**
- Create: `prisma/migrations/20261226180000_download_permission/migration.sql`
- Modify: `prisma/schema.prisma`, `src/server/auth/session.ts`, `src/server/admin/people.ts`, `src/app/admin/people/actions.ts`, `src/app/admin/people/page.tsx`, `src/components/admin/people-manager.tsx`, `src/messages/en.ts`
- Test: `src/server/auth/session.db.test.ts`, `src/server/admin/people.db.test.ts`, `src/app/api/progress/route.test.ts`

**Interfaces:**
- Produces: `SessionUser.canDownload: boolean`; `setCanDownload({ id }, canDownload: boolean, db): Promise<ActionResult<null>>`; `Person.canDownload: boolean`; actions `allowDownloadsAction`, `stopDownloadsAction`; texts `messages.admin.peoplePage.{allowDownloads, stopDownloads, canDownload}`.

- [ ] **Step 1: Write the failing tests**

In `src/server/auth/session.db.test.ts` add `canDownload: false,` after `shared: false,` in the expected user, and add:

```ts
  it("lets the ADMIN download always, a friend only when allowed", async () => {
    const friend = await makeUser();
    const { token } = await createSession(friend.id);
    expect((await findSessionUser(token))?.canDownload).toBe(false);

    await db.user.update({
      where: { id: friend.id },
      data: { canDownload: true },
    });
    expect((await findSessionUser(token))?.canDownload).toBe(true);

    // The owner's column stays false; the role is enough.
    await db.user.update({
      where: { id: friend.id },
      data: { role: "ADMIN", canDownload: false },
    });
    expect((await findSessionUser(token))?.canDownload).toBe(true);
  });
```

In `src/server/admin/people.db.test.ts` import `setCanDownload`, add `canDownload: false,` after `shared: false,` in the `toEqual` of "lists the friends by name, without the owner", and add:

```ts
describe("setCanDownload", () => {
  const column = async (id: string) =>
    (await db.user.findUniqueOrThrow({ where: { id } })).canDownload;

  it("is off for a new account, and goes on and off without a logout", async () => {
    const { id } = await addMinh();
    const { token } = await createSession(id);
    expect(await column(id)).toBe(false);

    expect(await setCanDownload({ id }, true, db)).toEqual({
      ok: true,
      data: null,
    });
    expect((await listPeople(db))[0]).toMatchObject({ canDownload: true });
    expect((await findSessionUser(token))?.canDownload).toBe(true);

    await setCanDownload({ id }, false, db);
    expect((await findSessionUser(token))?.canDownload).toBe(false);
  });

  it("cannot change the owner's account or a missing one", async () => {
    const owner = await addOwner();
    for (const id of [owner.id, "missing"]) {
      expect(await setCanDownload({ id }, true, db)).toEqual({
        ok: false,
        error: "not_found",
      });
    }
    expect(await column(owner.id)).toBe(false);
  });
});
```

In `src/app/api/progress/route.test.ts` add `canDownload: false,` to `friend`, so it stays a complete user.

- [ ] **Step 2: Run them to see them fail**

Run: `pnpm test:db src/server/auth/session.db.test.ts src/server/admin/people.db.test.ts`
Expected: FAIL, `setCanDownload` is not a function and `canDownload` is unknown.

- [ ] **Step 3: Add the column**

In `prisma/schema.prisma`, after `shared` in `model User`:

```prisma
  /// May download photos, albums and videos. The ADMIN always may.
  canDownload  Boolean    @default(false)
```

`prisma/migrations/20261226180000_download_permission/migration.sql`:

```sql
-- Downloads are a permission per account, off until the owner turns it on. Only adds a column.

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "canDownload" BOOLEAN NOT NULL DEFAULT false;
```

Run: `pnpm exec prisma generate`

The owner's `pnpm dev` runs from this folder, and login fails there until its database has the column too. Check that `DATABASE_URL` points to `localhost`, then run `pnpm exec prisma migrate deploy`. It only adds the column. Never run it against another host.

- [ ] **Step 4: Read the permission with the session**

In `src/server/auth/session.ts`, add to `SessionUser`:

```ts
  /** May download. The one place this is decided; nothing else reads the column. */
  canDownload: boolean;
```

and to the object `findSessionUser` returns:

```ts
    canDownload: user.role === "ADMIN" || user.canDownload,
```

- [ ] **Step 5: Turn it on and off**

In `src/server/admin/people.ts` add `/** May download photos, albums and videos. */ canDownload: boolean;` to `Person`, `canDownload: true` to the `select`, `canDownload: user.canDownload` to the mapped object, and:

```ts
/** Lets a friend download, or stops it. Works from their next request. */
export async function setCanDownload(
  { id }: { id: string },
  canDownload: boolean,
  db: PrismaClient,
): Promise<ActionResult<null>> {
  try {
    await db.user.update({ where: { id, ...FRIENDS }, data: { canDownload } });
    return { ok: true, data: null };
  } catch (error) {
    if (isNotFound(error)) return { ok: false, error: "not_found" };
    throw error;
  }
}
```

In `src/app/admin/people/actions.ts` import `setCanDownload` and add:

```ts
export const allowDownloadsAction = adminAction(idInput, async (input) => {
  const result = await setCanDownload(input, true, db);
  if (result.ok) revalidatePath(routes.admin.people);
  return result;
});

export const stopDownloadsAction = adminAction(idInput, async (input) => {
  const result = await setCanDownload(input, false, db);
  if (result.ok) revalidatePath(routes.admin.people);
  return result;
});
```

In `src/messages/en.ts`, in `peoplePage` after `unblock`:

```ts
      canDownload: "Can download",
      allowDownloads: "Allow downloads",
      stopDownloads: "Stop downloads",
```

In `src/app/admin/people/page.tsx` import both actions and pass `allowDownloadsAction={allowDownloadsAction}` and `stopDownloadsAction={stopDownloadsAction}`.

In `src/components/admin/people-manager.tsx`:
- `PersonRow` gets `canDownload: boolean;`.
- The props of `PersonItem` and `PeopleManager` get `allowDownloadsAction: Action<null>;` and `stopDownloadsAction: Action<null>;` (`PersonItem` also destructures them; `PeopleManager` passes them on in `rowActions`).
- In `PersonItem`:

```tsx
  const [downloadState, downloadForm, changingDownloads] = useActionState<
    ActionResult<null> | null,
    FormData
  >(person.canDownload ? stopDownloadsAction : allowDownloadsAction, null);
  const pending = resetting || blocking || deleting || changingDownloads;
```

- The badge, after the "Shared" badge:

```tsx
          {person.canDownload ? (
            <Badge variant="outline">{peoplePage.canDownload}</Badge>
          ) : null}
```

- The button, between "New password" and "Block":

```tsx
        <RowAction id={person.id} action={downloadForm}>
          <Button
            type="submit"
            variant="outline"
            size="lg"
            disabled={pending}
            className={ROW_BUTTON_CLASS}
          >
            {person.canDownload
              ? peoplePage.stopDownloads
              : peoplePage.allowDownloads}
          </Button>
        </RowAction>
```

- `<ActionError state={downloadState} />` after the one for `blockState`.

- [ ] **Step 6: Run the tests and the type check**

Run in parallel: `pnpm test:db`, `pnpm check`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add prisma src && git commit -m "feat: add a download permission to each friend's account

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
```

---

### Task 2: Download a photo and an album

**Files:**
- Create: `src/lib/download-names.ts`, `src/lib/download-schemas.ts`, `src/server/downloads/{answers,zip,find,album-archive,limits}.ts`, `src/app/api/downloads/photos/[id]/route.ts`, `src/app/api/downloads/albums/[slug]/route.ts`, `test/fixtures/read-zip.ts`
- Modify: `src/lib/image-limits.ts`, `src/lib/routes.ts`, `src/server/auth/require.ts`, `src/server/rate-limit/config.ts`, `src/server/rate-limit/request-limit.ts`, `src/messages/en.ts`, `test/require-auth.test.ts`
- Test: `src/server/downloads/zip.test.ts`, `src/app/api/downloads/downloads.db.test.ts`

**Interfaces:**
- Consumes: `SessionUser.canDownload`.
- Produces:
  - `photoFileName(slug: string, number: number): string`
  - `routes.downloads.{photo(id), album(slug), video(slug)}: string`
  - `requireDownloader(): Promise<SessionUser | Response>`
  - `refuse(status: 401 | 403 | 404 | 503): Response`, `fileHeaders(name, contentType): Record<string, string>`, `unavailable(kind, error): Response`
  - `countDownload(kind: "album" | "photo" | "video", user): Response | null`
  - `findAlbum`, `findPhoto`, `findVideo(slug, user, db): Promise<{ slug: string; videoId: string } | null>`
  - `readZip(zip: Buffer): { name: string; data: Buffer }[]`

- [ ] **Step 1: Write a ZIP reader for the tests**

`test/fixtures/read-zip.ts`. It reads the list at the end of the archive, as unzip programs do, and checks every CRC.

```ts
import { crc32 } from "node:zlib";

const END_MARK = Buffer.from([0x50, 0x4b, 5, 6]);
const CENTRAL_SIZE = 46;
const LOCAL_SIZE = 30;

/** The files of an archive that only stores them. Throws when it is damaged. */
export function readZip(zip: Buffer): { name: string; data: Buffer }[] {
  const end = zip.lastIndexOf(END_MARK);
  if (end < 0) throw new Error("no end of archive");
  const count = zip.readUInt16LE(end + 10);
  let at = zip.readUInt32LE(end + 16);
  return Array.from({ length: count }, () => {
    const crc = zip.readUInt32LE(at + 16);
    const size = zip.readUInt32LE(at + 24);
    const nameLength = zip.readUInt16LE(at + 28);
    const local = zip.readUInt32LE(at + 42);
    const name = zip.toString("ascii", at + CENTRAL_SIZE, at + CENTRAL_SIZE + nameLength);
    const start = local + LOCAL_SIZE + zip.readUInt16LE(local + 26);
    const data = zip.subarray(start, start + size);
    if (crc32(data) !== crc) throw new Error(`${name} is damaged`);
    at += CENTRAL_SIZE + nameLength;
    return { name, data };
  });
}
```

- [ ] **Step 2: Write the failing ZIP tests**

`src/server/downloads/zip.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { readZip } from "../../../test/fixtures/read-zip";
import { streamOf, zipChunks, type ZipFile } from "./zip";

const NOW = new Date("2026-12-26T10:20:30Z");

function files(count: number, failAt?: number) {
  const seen = { read: 0, closed: false };
  async function* make(): AsyncGenerator<ZipFile> {
    try {
      for (let n = 1; n <= count; n++) {
        if (n === failAt) throw new Error("storage is gone");
        seen.read += 1;
        yield { name: `a-${n}.webp`, data: Buffer.alloc(n * 100, n) };
      }
    } finally {
      seen.closed = true;
    }
  }
  return { seen, stream: streamOf(zipChunks(make(), NOW)) };
}

const bytes = async (stream: ReadableStream) =>
  Buffer.from(await new Response(stream).arrayBuffer());

describe("zip", () => {
  it("keeps names, order and content", async () => {
    const zip = readZip(await bytes(files(3).stream));
    expect(zip.map(({ name }) => name)).toEqual([
      "a-1.webp",
      "a-2.webp",
      "a-3.webp",
    ]);
    expect(zip[2]!.data.equals(Buffer.alloc(300, 3))).toBe(true);
  });

  it("writes the CRC other programs expect", async () => {
    // The check value of CRC-32 for these nine digits, from its definition.
    async function* digits() {
      yield { name: "a", data: Buffer.from("123456789") };
    }
    const zip = await bytes(streamOf(zipChunks(digits(), NOW)));
    expect(zip.readUInt32LE(14)).toBe(0xcbf43926);
  });

  it("reads one file at a time, and only when asked", async () => {
    const { seen, stream } = files(5);
    const reader = stream.getReader();
    expect(seen.read).toBe(0);
    await reader.read();
    await reader.read();
    expect(seen.read).toBe(1);
  });

  it("stops reading when the download is cancelled", async () => {
    const { seen, stream } = files(5);
    const reader = stream.getReader();
    await reader.read();
    await reader.cancel();
    expect(seen).toEqual({ read: 1, closed: true });
  });

  it("breaks off instead of leaving a file out", async () => {
    await expect(bytes(files(3, 2).stream)).rejects.toThrow("storage is gone");
  });
});
```

Run: `pnpm test src/server/downloads/zip.test.ts`
Expected: FAIL, `./zip` does not exist.

- [ ] **Step 3: Write the ZIP writer**

`src/server/downloads/zip.ts`. This code was tried on 2026-12-26 with 300 files: `unzip -t`, Python's `zipfile` and macOS `ditto` all opened the result.

```ts
import "server-only";
import { crc32 } from "node:zlib";

export type ZipFile = {
  /** Plain ASCII, which every unzip program reads the same way. */
  name: string;
  data: Uint8Array;
};

const LOCAL_HEADER = 0x04034b50;
const CENTRAL_HEADER = 0x02014b50;
const END_OF_ARCHIVE = 0x06054b50;
/** ZIP version 1.0: files that are only stored. */
const VERSION = 10;
/** Sizes and positions are 32 bits wide in the simple format. */
const MAX_ARCHIVE_BYTES = 0xffffffff;

/** The two-second clock of the ZIP format, in UTC. */
function dosDateTime(date: Date): { time: number; day: number } {
  return {
    time:
      (date.getUTCHours() << 11) |
      (date.getUTCMinutes() << 5) |
      (date.getUTCSeconds() >> 1),
    day:
      ((date.getUTCFullYear() - 1980) << 9) |
      ((date.getUTCMonth() + 1) << 5) |
      date.getUTCDate(),
  };
}

/**
 * A ZIP archive, piece by piece. Files are stored as they are: WebP does not
 * get smaller. Holds one file in memory at a time.
 *
 * @param modified - The date every file gets.
 * @throws {RangeError} When the archive passes 4 GB.
 */
export async function* zipChunks(
  files: AsyncIterable<ZipFile>,
  modified: Date,
): AsyncGenerator<Uint8Array, void> {
  const { time, day } = dosDateTime(modified);
  const directory: Buffer[] = [];
  let offset = 0;

  for await (const { name, data } of files) {
    const nameBytes = Buffer.from(name, "ascii");
    // The same 26 bytes stand in the header before the file and in the list
    // at the end.
    const shared = Buffer.alloc(26);
    shared.writeUInt16LE(VERSION, 0);
    shared.writeUInt16LE(time, 6);
    shared.writeUInt16LE(day, 8);
    shared.writeUInt32LE(crc32(data), 10);
    shared.writeUInt32LE(data.byteLength, 14);
    shared.writeUInt32LE(data.byteLength, 18);
    shared.writeUInt16LE(nameBytes.length, 22);

    const localStart = Buffer.alloc(4);
    localStart.writeUInt32LE(LOCAL_HEADER);
    const local = Buffer.concat([localStart, shared, nameBytes]);

    const centralStart = Buffer.alloc(6);
    centralStart.writeUInt32LE(CENTRAL_HEADER);
    centralStart.writeUInt16LE(VERSION, 4);
    const centralEnd = Buffer.alloc(14);
    centralEnd.writeUInt32LE(offset, 10);
    directory.push(
      Buffer.concat([centralStart, shared, centralEnd, nameBytes]),
    );

    offset += local.length + data.byteLength;
    if (offset > MAX_ARCHIVE_BYTES) {
      throw new RangeError("archive is too large");
    }
    yield local;
    yield data;
  }

  const central = Buffer.concat(directory);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(END_OF_ARCHIVE);
  end.writeUInt16LE(directory.length, 8);
  end.writeUInt16LE(directory.length, 10);
  end.writeUInt32LE(central.length, 12);
  end.writeUInt32LE(offset, 16);
  yield central;
  yield end;
}

/** Runs the generator only as fast as the reader takes the pieces. */
export function streamOf(
  chunks: AsyncGenerator<Uint8Array, void>,
): ReadableStream<Uint8Array> {
  return new ReadableStream<Uint8Array>(
    {
      async pull(controller) {
        const { done, value } = await chunks.next();
        if (done) controller.close();
        else controller.enqueue(value);
      },
      async cancel() {
        await chunks.return();
      },
    },
    // Read nothing before it is asked for.
    { highWaterMark: 0 },
  );
}
```

Run: `pnpm test src/server/downloads/zip.test.ts`
Expected: PASS, 5 tests.

- [ ] **Step 4: Write the failing route tests**

`src/app/api/downloads/downloads.db.test.ts`. It uses the real database, a storage folder of its own and real sessions; only what Next.js provides is replaced.

```ts
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { messages } from "@/messages/en";
import { createSession } from "@/server/auth/session";
import { db } from "@/server/db/client";
import { createLocalDriver } from "@/server/storage/local-driver";
import type { StorageService } from "@/server/storage/types";
import { cleanDatabase } from "../../../../test/clean-database";
import { readZip } from "../../../../test/fixtures/read-zip";

const session = vi.hoisted(() => ({ token: undefined as string | undefined }));
const services = vi.hoisted(() => ({
  storage: undefined as unknown,
}));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: () => (session.token ? { value: session.token } : undefined),
  }),
}));
vi.mock("next/server", () => ({ connection: async () => undefined }));
vi.mock("next/navigation", () => ({
  unauthorized: vi.fn(),
  forbidden: vi.fn(),
  redirect: vi.fn(),
}));
vi.mock("@/server/storage", async (original) => ({
  ...(await original<object>()),
  getStorage: () => services.storage,
}));

import { GET as getAlbum } from "./albums/[slug]/route";
import { GET as getPhoto } from "./photos/[id]/route";

let root: string;
let storage: StorageService;

beforeEach(async () => {
  await cleanDatabase(db);
  root = await mkdtemp(join(tmpdir(), "os-downloads-"));
  storage = createLocalDriver({
    rootDir: root,
    baseUrl: "http://localhost:3000",
    secret: "s".repeat(32),
  });
  services.storage = storage;
  session.token = undefined;
});
afterEach(() => rm(root, { recursive: true, force: true }));

const request = (headers?: HeadersInit) =>
  new Request("http://localhost:3000/api/downloads", { headers });
const album = (slug: string) =>
  getAlbum(request(), { params: Promise.resolve({ slug }) });
const photo = (id: string) =>
  getPhoto(request(), { params: Promise.resolve({ id }) });

type Who = "ADMIN" | "allowed" | "not allowed" | "blocked";

/** Logs in as a new account of this kind. */
async function as(who: Who) {
  const user = await db.user.create({
    data: {
      email: `${who.replace(" ", "-")}-${Math.random()}@example.com`,
      displayName: who,
      passwordHash: "x",
      role: who === "ADMIN" ? "ADMIN" : "READER",
      canDownload: who === "allowed" || who === "blocked",
    },
  });
  session.token = (await createSession(user.id)).token;
  if (who === "blocked") {
    await db.user.update({
      where: { id: user.id },
      data: { blockedAt: new Date() },
    });
  }
}

const PUBLISHED = {
  status: "PUBLISHED",
  ageRating: "ALL",
  rightsNote: "Original work by the owner",
} as const;

/** An album whose READY photos hold their own id as content. */
async function makeAlbum(slug: string, photoIds: string[], extra: object = {}) {
  const title = await db.title.create({
    data: { type: "ALBUM", name: slug, slug, ...PUBLISHED, ...extra },
  });
  for (const [index, id] of photoIds.entries()) {
    const imageKey = `albums/${id}/large.webp`;
    const bucket = title.ownerOnly ? "private" : "public";
    await storage.put(bucket, imageKey, Buffer.from(id), "image/webp");
    await db.photo.create({
      data: {
        id,
        titleId: title.id,
        // Gaps, as after a delete.
        position: (index + 1) * 10,
        status: "READY",
        width: 3,
        height: 2,
        imageKey,
        thumbKey: `albums/${id}/thumb.webp`,
      },
    });
  }
  return title;
}

const unzip = async (response: Response) =>
  readZip(Buffer.from(await response.arrayBuffer())).map(
    ({ name, data }) => `${name}: ${data}`,
  );

describe("who may download", () => {
  it.each([
    ["nobody", undefined, 401, messages.download.login],
    ["a blocked friend", "blocked", 401, messages.download.login],
    ["a friend without the permission", "not allowed", 403, messages.download.notAllowed],
  ] as const)("refuses %s", async (_, who, status, text) => {
    await makeAlbum("trip", ["p1"]);
    if (who) await as(who);
    for (const response of [await album("trip"), await photo("p1")]) {
      expect(response.status).toBe(status);
      expect(await response.text()).toBe(text);
      expect(response.headers.get("cache-control")).toBe("private, no-store");
    }
  });

  it.each(["allowed", "ADMIN"] as const)("serves %s", async (who) => {
    await makeAlbum("trip", ["p1"]);
    await as(who);
    expect((await album("trip")).status).toBe(200);
    expect((await photo("p1")).status).toBe(200);
  });

  it("stops at once when the permission is taken away", async () => {
    await makeAlbum("trip", ["p1"]);
    await as("allowed");
    expect((await photo("p1")).status).toBe(200);
    await db.user.updateMany({ data: { canDownload: false } });
    expect((await photo("p1")).status).toBe(403);
  });

  it.each([
    ["a draft", { status: "DRAFT" }],
    ["an owner-only album", { status: "READY", ownerOnly: true }],
  ])("gives %s to the ADMIN only", async (_, extra) => {
    await makeAlbum("secret", ["p1"], extra);
    await as("allowed");
    expect((await album("secret")).status).toBe(404);
    expect((await photo("p1")).status).toBe(404);
    await as("ADMIN");
    expect(await unzip(await album("secret"))).toEqual(["secret-001.webp: p1"]);
    expect(await (await photo("p1")).text()).toBe("p1");
  });
});

describe("files", () => {
  it("sends the album in order, without unfinished photos", async () => {
    const { id: titleId } = await makeAlbum("trip", ["p1", "p2", "p3"]);
    await db.photo.create({ data: { titleId, position: 15 } });
    await as("allowed");
    const response = await album("trip");
    expect(Object.fromEntries(response.headers)).toMatchObject({
      "content-type": "application/zip",
      "content-disposition": 'attachment; filename="trip.zip"',
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
    });
    expect(await unzip(response)).toEqual([
      "trip-001.webp: p1",
      "trip-002.webp: p2",
      "trip-003.webp: p3",
    ]);
  });

  it("names a photo by its place, as the full-screen view counts", async () => {
    const { id: titleId } = await makeAlbum("trip", ["p1", "p2", "p3"]);
    await db.photo.create({ data: { titleId, position: 15 } });
    await as("allowed");
    const response = await photo("p2");
    expect(Object.fromEntries(response.headers)).toMatchObject({
      "content-type": "image/webp",
      "content-disposition": 'attachment; filename="trip-002.webp"',
    });
    expect(await response.text()).toBe("p2");
  });

  it("answers 404 to what does not exist or cannot be downloaded", async () => {
    await makeAlbum("empty", []);
    await db.title.create({ data: { type: "COMIC", name: "C", slug: "comic" } });
    await as("ADMIN");
    for (const slug of ["empty", "comic", "missing", "Not a slug", "../x"]) {
      expect((await album(slug)).status, slug).toBe(404);
    }
    for (const id of ["missing", "../x", ""]) {
      expect((await photo(id)).status, id).toBe(404);
    }
  });

  it("answers 503 when the first photo cannot be read", async () => {
    await makeAlbum("trip", ["p1", "p2"]);
    await storage.delete("public", "albums/p1/large.webp");
    await as("allowed");
    for (const response of [await album("trip"), await photo("p1")]) {
      expect(response.status).toBe(503);
      expect(await response.text()).toBe(messages.download.unavailable);
    }
  });

  it("breaks off when a later photo cannot be read", async () => {
    await makeAlbum("trip", ["p1", "p2"]);
    await storage.delete("public", "albums/p2/large.webp");
    await as("allowed");
    const response = await album("trip");
    expect(response.status).toBe(200);
    await expect(response.arrayBuffer()).rejects.toThrow();
  });
});

describe("limits", () => {
  const albums = async (count: number) => {
    const statuses: number[] = [];
    for (let n = 0; n < count; n++) {
      const response = await album("trip");
      statuses.push(response.status);
      await response.body?.cancel();
    }
    return statuses;
  };

  it("gives each friend 10 albums an hour", async () => {
    await makeAlbum("trip", ["p1"]);
    await as("allowed");
    expect(await albums(10)).toEqual(Array(10).fill(200));
    const refused = await album("trip");
    expect(refused.status).toBe(429);
    expect(refused.headers.get("retry-after")).toBe("3600");
    expect(await refused.text()).toBe(messages.download.tooMany);
    // Photos and other friends have their own budget.
    expect((await photo("p1")).status).toBe(200);
    await as("allowed");
    expect((await album("trip")).status).toBe(200);
  });

  it("does not limit the ADMIN", async () => {
    await makeAlbum("trip", ["p1"]);
    await as("ADMIN");
    expect(await albums(12)).toEqual(Array(12).fill(200));
  });
});
```

Run: `pnpm test:db src/app/api/downloads/downloads.db.test.ts`
Expected: FAIL, the routes do not exist.

- [ ] **Step 5: Names, input, addresses, texts and limits**

`src/lib/download-names.ts`:

```ts
/** A photo's file name; `number` counts the album's processed photos from 1. */
export const photoFileName = (slug: string, number: number): string =>
  `${slug}-${String(number).padStart(3, "0")}.webp`;
```

`src/lib/download-schemas.ts` (titles use the existing `slug` schema):

```ts
import { z } from "zod";

/** The id of a photo in a download address. */
export const photoIdInput = z.string().regex(/^[a-z0-9]{1,64}$/i);
```

`src/lib/image-limits.ts`, after `MAX_PHOTOS_PER_ALBUM`:

```ts
/** Converted photos are far smaller. 300 of these stay below a ZIP's 4 GB. */
export const MAX_DOWNLOAD_PHOTO_BYTES = 10 * 1024 * 1024;
```

`src/lib/routes.ts`, after `recentTitles`:

```ts
  /** Files, for a plain `<a>`: a `<Link>` would download while prefetching. */
  downloads: {
    photo: (id: string): string =>
      `${API_BASE}/downloads/photos/${encodeURIComponent(id)}`,
    album: (slug: string): string =>
      `${API_BASE}/downloads/albums/${encodeURIComponent(slug)}`,
    video: (slug: string): string =>
      `${API_BASE}/downloads/videos/${encodeURIComponent(slug)}`,
  },
```

`src/messages/en.ts`, after `rateLimited`:

```ts
  download: {
    login: "Log in, then try again.",
    notAllowed: "Your account may not download. Ask the owner.",
    missing: "There is no such file.",
    tooMany: "You have downloaded a lot in the last hour. Try again later.",
    unavailable: "The file cannot be loaded right now. Try again later.",
  },
```

`src/server/rate-limit/config.ts`, in `REQUEST_LIMITS`:

```ts
  /** Downloads, per account. The ADMIN has no limit. */
  downloadAlbum: { max: 10, windowMs: 60 * ONE_MINUTE_MS },
  downloadPhoto: { max: 300, windowMs: 60 * ONE_MINUTE_MS },
  /** Continuing a video after a break is a request of its own. */
  downloadVideo: { max: 30, windowMs: 60 * ONE_MINUTE_MS },
```

`src/server/rate-limit/request-limit.ts`:

```ts
/** The plain-text 429 answer, telling the client when to try again. */
export function tooManyRequests(
  limiter: SlidingWindow,
  message: string = messages.rateLimited,
): Response {
  return new Response(message, {
```

- [ ] **Step 6: Answers, guard and limits**

`src/server/downloads/answers.ts`:

```ts
import "server-only";
import { messages } from "@/messages/en";
import { log } from "@/server/log";
import { StorageError } from "@/server/storage/types";
import { VideoError } from "@/server/video/types";

const PRIVATE = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
} as const;

const REASONS = {
  401: messages.download.login,
  403: messages.download.notAllowed,
  404: messages.download.missing,
  503: messages.download.unavailable,
} as const;

/** A short text page: the browser shows it when a download link is refused. */
export const refuse = (status: keyof typeof REASONS): Response =>
  new Response(REASONS[status], {
    status,
    headers: { ...PRIVATE, "Content-Type": "text/plain; charset=utf-8" },
  });

/** @param name - Made from a slug, so it needs no escaping. */
export const fileHeaders = (
  name: string,
  contentType: string,
): Record<string, string> => ({
  ...PRIVATE,
  "Content-Type": contentType,
  "Content-Disposition": `attachment; filename="${name}"`,
});

/** 503 when storage or the video provider failed; anything else is a bug. */
export function unavailable(kind: string, error: unknown): Response {
  if (!(error instanceof StorageError || error instanceof VideoError)) {
    throw error;
  }
  log.error("download.failed", { kind, error });
  return refuse(503);
}
```

`src/server/auth/require.ts` (import `refuse` from `@/server/downloads/answers`):

```ts
/**
 * For the download routes. Unlike the others it returns the refusal, because
 * the browser shows it to a person and `forbidden()` in a route is empty.
 */
export async function requireDownloader(): Promise<SessionUser | Response> {
  const user = await getSessionUser();
  if (!user) return refuse(401);
  return user.canDownload ? user : refuse(403);
}
```

`src/server/downloads/limits.ts`:

```ts
import "server-only";
import { messages } from "@/messages/en";
import type { SessionUser } from "@/server/auth/session";
import { log } from "@/server/log";
import {
  REQUEST_LIMIT_MAX_KEYS,
  REQUEST_LIMITS,
} from "@/server/rate-limit/config";
import { tooManyRequests } from "@/server/rate-limit/request-limit";
import { createSlidingWindow } from "@/server/rate-limit/sliding-window";

const limiter = (limit: { max: number; windowMs: number }) =>
  createSlidingWindow({ ...limit, maxKeys: REQUEST_LIMIT_MAX_KEYS });

const limiters = {
  album: limiter(REQUEST_LIMITS.downloadAlbum),
  photo: limiter(REQUEST_LIMITS.downloadPhoto),
  video: limiter(REQUEST_LIMITS.downloadVideo),
};

/**
 * Counts one download of this account. The ADMIN is never limited.
 *
 * @returns null when it may go on, otherwise the 429 answer.
 */
export function countDownload(
  kind: keyof typeof limiters,
  user: Pick<SessionUser, "id" | "role">,
): Response | null {
  if (user.role === "ADMIN") return null;
  const window = limiters[kind];
  if (window.count(user.id) >= window.max) {
    log.warn("rate_limited", { userId: user.id, download: kind });
    return tooManyRequests(window, messages.download.tooMany);
  }
  window.add(user.id);
  return null;
}
```

In `test/require-auth.test.ts` change the guard and the test's name:

```ts
const GUARD =
  /requireUser\(|requireAdmin\(|requireApiUser\(|requireDownloader\(/;
```

- [ ] **Step 7: Find the files and build the archive**

`src/server/downloads/find.ts`:

```ts
import "server-only";
import type { PrismaClient } from "@/generated/prisma/client";
import type { SessionUser } from "@/server/auth/session";
import { readyPhotos, visibleTitle } from "@/server/catalog/visibility";
import { imageBucket } from "@/server/storage/image-bucket";
import type { Bucket } from "@/server/storage/types";

type Downloader = Pick<SessionUser, "role">;

/** The ADMIN also downloads drafts and owner-only titles. */
const visibleTo = ({ role }: Downloader) =>
  role === "ADMIN" ? {} : visibleTitle;

export type AlbumFiles = {
  slug: string;
  bucket: Bucket;
  /** At least one, in album order. */
  keys: string[];
};

/** The processed photos of an album, or null when there is nothing to send. */
export async function findAlbum(
  slug: string,
  user: Downloader,
  db: PrismaClient,
): Promise<AlbumFiles | null> {
  const album = await db.title.findFirst({
    where: { ...visibleTo(user), type: "ALBUM", slug },
    select: {
      ownerOnly: true,
      photos: { ...readyPhotos, select: { imageKey: true } },
    },
  });
  if (!album) return null;
  const keys = album.photos.flatMap(({ imageKey }) => imageKey ?? []);
  return keys.length > 0 ? { slug, bucket: imageBucket(album), keys } : null;
}

/** One processed photo and its place in the album, from 1. */
export async function findPhoto(
  id: string,
  user: Downloader,
  db: PrismaClient,
): Promise<{
  slug: string;
  bucket: Bucket;
  key: string;
  number: number;
} | null> {
  const photo = await db.photo.findFirst({
    where: {
      id,
      status: "READY",
      title: { ...visibleTo(user), type: "ALBUM" },
    },
    select: {
      imageKey: true,
      title: {
        select: {
          slug: true,
          ownerOnly: true,
          photos: { ...readyPhotos, select: { id: true } },
        },
      },
    },
  });
  if (!photo?.imageKey) return null;
  const { title, imageKey } = photo;
  return {
    slug: title.slug,
    bucket: imageBucket(title),
    key: imageKey,
    number: title.photos.findIndex((other) => other.id === id) + 1,
  };
}

/** The provider's id of a video whose file is ready. */
export async function findVideo(
  slug: string,
  user: Downloader,
  db: PrismaClient,
): Promise<{ slug: string; videoId: string } | null> {
  const title = await db.title.findFirst({
    where: { ...visibleTo(user), type: "VIDEO", slug },
    select: { video: { select: { status: true, bunnyVideoId: true } } },
  });
  const video = title?.video;
  return video?.status === "READY" && video.bunnyVideoId
    ? { slug, videoId: video.bunnyVideoId }
    : null;
}
```

`src/server/downloads/album-archive.ts`:

```ts
import "server-only";
import { photoFileName } from "@/lib/download-names";
import { MAX_DOWNLOAD_PHOTO_BYTES } from "@/lib/image-limits";
import { log } from "@/server/log";
import type { StorageService } from "@/server/storage/types";
import type { AlbumFiles } from "./find";
import { streamOf, zipChunks, type ZipFile } from "./zip";

/**
 * An album as one ZIP file. The first photo is read before this returns, so a
 * storage problem is known before the answer starts. When a later one cannot
 * be read the stream fails, and the browser reports a failed download.
 *
 * @throws {StorageError} When the first photo cannot be read.
 */
export async function albumArchive(
  { slug, bucket, keys }: AlbumFiles,
  storage: StorageService,
  now: Date,
): Promise<ReadableStream<Uint8Array>> {
  const read = (key: string) =>
    storage.get(bucket, key, MAX_DOWNLOAD_PHOTO_BYTES);
  let first: Buffer | null = await read(keys[0]!);

  async function* files(): AsyncGenerator<ZipFile> {
    try {
      for (const [index, key] of keys.entries()) {
        const data: Buffer = first ?? (await read(key));
        first = null;
        yield { name: photoFileName(slug, index + 1), data };
      }
    } catch (error) {
      log.error("download.cut", { slug, error });
      throw error;
    }
  }
  return streamOf(zipChunks(files(), now));
}
```

- [ ] **Step 8: The two routes**

`src/app/api/downloads/albums/[slug]/route.ts`:

```ts
import { slug as slugInput } from "@/lib/catalog-schemas";
import { requireDownloader } from "@/server/auth/require";
import { db } from "@/server/db/client";
import { albumArchive } from "@/server/downloads/album-archive";
import { fileHeaders, refuse, unavailable } from "@/server/downloads/answers";
import { findAlbum } from "@/server/downloads/find";
import { countDownload } from "@/server/downloads/limits";
import { getStorage } from "@/server/storage";

/** All photos of an album as one ZIP file. */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ slug: string }> },
): Promise<Response> {
  const user = await requireDownloader();
  if (user instanceof Response) return user;
  const input = slugInput.safeParse((await params).slug);
  const album = input.success ? await findAlbum(input.data, user, db) : null;
  if (!album) return refuse(404);
  const limited = countDownload("album", user);
  if (limited) return limited;
  try {
    return new Response(await albumArchive(album, getStorage(), new Date()), {
      headers: fileHeaders(`${album.slug}.zip`, "application/zip"),
    });
  } catch (error) {
    return unavailable("album", error);
  }
}
```

`src/app/api/downloads/photos/[id]/route.ts`:

```ts
import { photoFileName } from "@/lib/download-names";
import { photoIdInput } from "@/lib/download-schemas";
import { MAX_DOWNLOAD_PHOTO_BYTES } from "@/lib/image-limits";
import { requireDownloader } from "@/server/auth/require";
import { db } from "@/server/db/client";
import { fileHeaders, refuse, unavailable } from "@/server/downloads/answers";
import { findPhoto } from "@/server/downloads/find";
import { countDownload } from "@/server/downloads/limits";
import { getStorage } from "@/server/storage";

/** One photo of an album, in the largest size that is kept. */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  const user = await requireDownloader();
  if (user instanceof Response) return user;
  const input = photoIdInput.safeParse((await params).id);
  const photo = input.success ? await findPhoto(input.data, user, db) : null;
  if (!photo) return refuse(404);
  const limited = countDownload("photo", user);
  if (limited) return limited;
  try {
    const { bucket, key, slug, number } = photo;
    const file = await getStorage().get(bucket, key, MAX_DOWNLOAD_PHOTO_BYTES);
    return new Response(new Uint8Array(file), {
      headers: fileHeaders(photoFileName(slug, number), "image/webp"),
    });
  } catch (error) {
    return unavailable("photo", error);
  }
}
```

- [ ] **Step 9: Run the tests**

Run in parallel: `pnpm test:db`, `pnpm check`
Expected: PASS. If the type check rejects `const data: Buffer = first ?? …` because `first` changes inside a closure, copy it to a local variable first; keep releasing it after use.

- [ ] **Step 10: Commit**

```bash
git add src test && git commit -m "feat: download a photo or a whole album

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
```

---

### Task 3: Download a video

**Files:**
- Create: `src/server/http/idle-limit.ts`, `src/server/downloads/mp4-height.ts`, `src/app/api/downloads/videos/[slug]/route.ts`
- Modify: `src/server/video/types.ts`, `bunny-driver.ts`, `local-driver.ts`, `src/lib/video-limits.ts`, `test/fixtures/fake-video.ts`
- Test: `src/server/http/idle-limit.test.ts`, `src/server/video/bunny-driver.test.ts`, `src/server/video/local-driver.test.ts`, `src/server/downloads/mp4-height.test.ts`, `src/app/api/downloads/downloads.db.test.ts`

**Interfaces:**
- Consumes: `requireDownloader`, `findVideo`, `countDownload`, `refuse`, `fileHeaders`, `unavailable`.
- Produces:
  - `VideoService.mp4Height(videoId: string): Promise<number | null>`
  - `VideoService.openMp4(videoId: string, part?: FilePart): Promise<Response | null>` with `type FilePart = { range?: string | null; ifRange?: string | null }`
  - `mp4Height(videoId: string): Promise<number | null>` from `mp4-height.ts`, which never throws a `VideoError`

- [ ] **Step 1: Write the failing test for the idle limit**

`src/server/http/idle-limit.test.ts`:

```ts
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { withIdleLimit } from "./idle-limit";

const LIMIT_MS = 1000;
beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

function source() {
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  const cancelled = vi.fn();
  const body = new ReadableStream<Uint8Array>({
    start: (given) => void (controller = given),
    cancel: cancelled,
  });
  return { body, controller, cancelled };
}

describe("withIdleLimit", () => {
  it("passes the bytes on, however slowly they are read", async () => {
    const { body, controller } = source();
    const reader = withIdleLimit(body, LIMIT_MS).getReader();
    controller.enqueue(new Uint8Array([1]));
    expect((await reader.read()).value).toEqual(new Uint8Array([1]));
    // The person downloading pauses for an hour.
    await vi.advanceTimersByTimeAsync(3_600_000);
    controller.enqueue(new Uint8Array([2]));
    expect((await reader.read()).value).toEqual(new Uint8Array([2]));
    controller.close();
    expect((await reader.read()).done).toBe(true);
  });

  it("fails and lets go when the sender is silent for too long", async () => {
    const { body, cancelled } = source();
    const read = withIdleLimit(body, LIMIT_MS).getReader().read();
    const failed = expect(read).rejects.toThrow("no data");
    await vi.advanceTimersByTimeAsync(LIMIT_MS);
    await failed;
    expect(cancelled).toHaveBeenCalledOnce();
  });

  it("tells the sender when the reader leaves", async () => {
    const { body, cancelled } = source();
    await withIdleLimit(body, LIMIT_MS).cancel();
    expect(cancelled).toHaveBeenCalledOnce();
  });
});
```

Run: `pnpm test src/server/http/idle-limit.test.ts`
Expected: FAIL, `./idle-limit` does not exist.

- [ ] **Step 2: Write the idle limit**

`src/server/http/idle-limit.ts`:

```ts
import "server-only";

/**
 * Passes a body on, and fails when its sender is silent for `limitMs`. Only
 * waiting for the sender counts: a slow or paused reader is no problem, so a
 * large file may take as long as it needs.
 */
export function withIdleLimit(
  body: ReadableStream<Uint8Array>,
  limitMs: number,
): ReadableStream<Uint8Array> {
  const reader = body.getReader();
  return new ReadableStream<Uint8Array>(
    {
      async pull(controller) {
        let timer: NodeJS.Timeout | undefined;
        const silent = new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error("no data")), limitMs);
        });
        try {
          const { done, value } = await Promise.race([reader.read(), silent]);
          if (done) controller.close();
          else controller.enqueue(value);
        } catch (error) {
          // Fails too when the connection broke, which is the same outcome.
          reader.cancel().catch(() => undefined);
          throw error;
        } finally {
          clearTimeout(timer);
        }
      },
      cancel: () => reader.cancel(),
    },
    // Read nothing before it is asked for.
    { highWaterMark: 0 },
  );
}
```

Run: `pnpm test src/server/http/idle-limit.test.ts`
Expected: PASS, 3 tests.

- [ ] **Step 3: Write the failing driver tests**

In `src/server/video/bunny-driver.test.ts`:

```ts
describe("MP4 files", () => {
  const FOLDER = "https://vz-1.b-cdn.net/vid";
  const VIDEO = {
    hasMP4Fallback: true,
    availableResolutions: "360p,720p,480p",
    thumbnailUrl: `${FOLDER}/thumbnail.jpg?v=2`,
  };
  const withFile = (file: () => Response, video: object = VIDEO) =>
    fake((call) =>
      call.url.startsWith(FOLDER) ? file() : Response.json(video),
    );

  it.each([
    ["the best quality", {}, 720],
    ["nothing above 1080p", { availableResolutions: "1080p,2160p" }, 1080],
    ["none without the fallback", { hasMP4Fallback: false }, null],
    ["none without a quality", { availableResolutions: null }, null],
    ["none without an address", { thumbnailUrl: null }, null],
  ])("knows %s", async (_, change, height) => {
    const { impl } = withFile(() => new Response(), { ...VIDEO, ...change });
    expect(await driver(impl).mp4Height("vid")).toBe(height);
  });

  it("gives null for a missing video or file", async () => {
    const noVideo = fake(() => new Response(null, { status: 404 }));
    expect(await driver(noVideo.impl).mp4Height("vid")).toBeNull();
    expect(await driver(noVideo.impl).openMp4("vid")).toBeNull();
    const noFile = withFile(() => new Response(null, { status: 404 }));
    expect(await driver(noFile.impl).openMp4("vid")).toBeNull();
  });

  it("opens the file as the site, without sending the API key to the CDN", async () => {
    const sent: { url: string; headers: Headers }[] = [];
    // Read from the init: `new Request` moves Referer out of `headers`.
    const impl = (async (url: string, init?: RequestInit) => {
      sent.push({ url, headers: new Headers(init?.headers) });
      return url.startsWith(FOLDER)
        ? new Response("mp4", { headers: { etag: '"1"' } })
        : Response.json(VIDEO);
    }) as typeof fetch;
    const file = await driver(impl).openMp4("vid");
    expect(await file?.text()).toBe("mp4");
    expect(file?.headers.get("etag")).toBe('"1"');
    expect(sent[1]?.url).toBe(`${FOLDER}/play_720p.mp4`);
    expect(sent[1]?.headers.get("referer")).toBe("https://site.example/");
    expect(sent[1]?.headers.get("accesskey")).toBeNull();
    expect(sent[1]?.headers.get("range")).toBeNull();
  });

  it("asks for a part when the browser continues a download", async () => {
    const { impl, calls } = withFile(
      () =>
        new Response("4", {
          status: 206,
          headers: { "content-range": "bytes 3-3/4" },
        }),
    );
    const file = await driver(impl).openMp4("vid", {
      range: "bytes=3-",
      ifRange: '"1"',
    });
    expect(file?.status).toBe(206);
    expect(file?.headers.get("content-range")).toBe("bytes 3-3/4");
    expect(calls[1]?.headers.get("range")).toBe("bytes=3-");
    expect(calls[1]?.headers.get("if-range")).toBe('"1"');
  });

  it("does not pass on a strange Range", async () => {
    const { impl, calls } = withFile(() => new Response("mp4"));
    await driver(impl).openMp4("vid", { range: "bytes=0-1,5-9" });
    expect(calls[1]?.headers.get("range")).toBeNull();
  });

  it("reports a refusal", async () => {
    const { impl } = withFile(() => new Response(null, { status: 403 }));
    await expect(driver(impl).openMp4("vid")).rejects.toThrow(
      "file answered 403",
    );
  });
});
```

In `src/server/video/local-driver.test.ts`:

```ts
  it("has a small MP4 file for every video, whole or in part", async () => {
    const video = driver();
    expect(await video.mp4Height("seed-video")).toBe(720);
    expect(await video.mp4Height("../x")).toBeNull();
    expect(await video.openMp4("../x")).toBeNull();

    const whole = await video.openMp4("seed-video");
    expect(whole?.status).toBe(200);
    const bytes = Buffer.from(await whole!.arrayBuffer());
    expect(bytes.length).toBe(1024);

    const rest = await video.openMp4("seed-video", { range: "bytes=1000-" });
    expect(rest?.status).toBe(206);
    expect(rest?.headers.get("content-range")).toBe("bytes 1000-1023/1024");
    expect(Buffer.from(await rest!.arrayBuffer())).toEqual(
      bytes.subarray(1000),
    );
  });
```

Run: `pnpm test src/server/video`
Expected: FAIL, `mp4Height` is not a function.

- [ ] **Step 4: Extend the service and both drivers**

`src/lib/video-limits.ts`:

```ts
/** The provider makes MP4 files up to this height. */
export const MP4_MAX_HEIGHT = 1080;
```

`src/server/video/types.ts`, before the interface and inside it:

```ts
/** The headers with which a browser continues a download after a break. */
export type FilePart = { range?: string | null; ifRange?: string | null };

  /** Height of the best MP4 file, such as 720; `null` when there is none. */
  mp4Height(videoId: string): Promise<number | null>;
  /**
   * Opens that file: 200 with all of it, 206 with the part asked for, or 416.
   * `null` when there is none.
   */
  openMp4(videoId: string, part?: FilePart): Promise<Response | null>;
```

`src/server/video/bunny-driver.ts` (import `withIdleLimit` and `MP4_MAX_HEIGHT`); next to the other schemas:

```ts
const mp4Body = z.object({
  hasMP4Fallback: z.boolean().nullish(),
  /** Such as "240p,360p,720p". */
  availableResolutions: z.string().nullish(),
  thumbnailUrl: z.url({ protocol: /^https$/ }).nullish(),
});
/** One part of a file, the only kind a continued download asks for. */
const ONE_RANGE = /^bytes=(\d+-\d*|-\d+)$/;
```

Inside `createBunnyDriver`, before `return {`, and use `asSite` in `thumbnail` too:

```ts
  /**
   * "Block Direct URL File Access" refuses a request to the CDN without the
   * Referer of an allowed domain.
   */
  const asSite = { Referer: `${new URL(config.siteOrigin).origin}/` };

  /** The best MP4 file. It stands in the same folder as the thumbnail. */
  async function findMp4(
    videoId: string,
  ): Promise<{ height: number; url: string } | null> {
    const response = await send(videoUrl(videoId), "GET");
    if (response.status === 404) return null;
    const video = await read(response, mp4Body);
    const heights = (video.availableResolutions ?? "")
      .split(",")
      .map((name) => Number.parseInt(name, 10))
      .filter((height) => height > 0 && height <= MP4_MAX_HEIGHT);
    if (!video.hasMP4Fallback || !video.thumbnailUrl || heights.length === 0) {
      return null;
    }
    const height = Math.max(...heights);
    const url = new URL(`play_${height}p.mp4`, video.thumbnailUrl);
    return { height, url: url.toString() };
  }

  /**
   * A file from the CDN. Unlike `request`, only the wait for the answer and
   * for each piece is limited, never the whole transfer.
   */
  async function openFile(
    url: string,
    headers: Record<string, string>,
  ): Promise<Response> {
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), REQUEST_TIMEOUT_MS);
    try {
      return await fetchImpl(url, {
        headers: { ...headers, ...asSite },
        signal: abort.signal,
        // Next.js would otherwise keep a copy of what it fetches.
        cache: "no-store",
      });
    } catch {
      throw new VideoError("network error");
    } finally {
      clearTimeout(timer);
    }
  }
```

In the returned object:

```ts
    async mp4Height(videoId) {
      return (await findMp4(videoId))?.height ?? null;
    },

    async openMp4(videoId, { range, ifRange } = {}) {
      const mp4 = await findMp4(videoId);
      if (!mp4) return null;
      const part: Record<string, string> = {};
      if (range && ONE_RANGE.test(range)) {
        part.Range = range;
        if (ifRange) part["If-Range"] = ifRange;
      }
      const file = await openFile(mp4.url, part);
      if (file.ok && file.body) {
        return new Response(withIdleLimit(file.body, REQUEST_TIMEOUT_MS), {
          status: file.status,
          headers: file.headers,
        });
      }
      await file.body?.cancel();
      if (file.status === 404) return null;
      if (file.status === 416) {
        return new Response(null, { status: 416, headers: file.headers });
      }
      throw new VideoError(`file answered ${file.status}`);
    },
```

`src/server/video/local-driver.ts`, next to the other constants and in the returned object:

```ts
/** Stands in for an MP4 file; the numbers show which part was sent. */
const FAKE_MP4 = Buffer.from(Array.from({ length: 1024 }, (_, i) => i % 256));
const FAKE_MP4_HEIGHT = 720;

    // Also for the seed's videos, which have no state file.
    mp4Height: async (videoId) =>
      SAFE_ID.test(videoId) ? FAKE_MP4_HEIGHT : null,

    async openMp4(videoId, { range } = {}) {
      if (!SAFE_ID.test(videoId)) return null;
      const size = FAKE_MP4.length;
      const start = Number(/^bytes=(\d+)-$/.exec(range ?? "")?.[1] ?? 0);
      const file = new Uint8Array(FAKE_MP4.subarray(start));
      return new Response(file, {
        status: start > 0 ? 206 : 200,
        headers: {
          "Accept-Ranges": "bytes",
          "Content-Length": String(file.length),
          ETag: '"local"',
          ...(start > 0
            ? { "Content-Range": `bytes ${start}-${size - 1}/${size}` }
            : {}),
        },
      });
    },
```

`test/fixtures/fake-video.ts`: add `const mp4s = new Map<string, { height: number; open: (part?: FilePart) => Response }>();`, import `FilePart`, return `mp4s` as well, and:

```ts
    mp4Height: async (videoId) => mp4s.get(videoId)?.height ?? null,
    openMp4: async (videoId, part) => mp4s.get(videoId)?.open(part) ?? null,
```

Run: `pnpm test src/server/video`
Expected: PASS.

- [ ] **Step 5: Write the failing route tests**

In `src/app/api/downloads/downloads.db.test.ts` add `video: undefined as unknown` to `services`, `let video: ReturnType<typeof fakeVideo>;`, and in `beforeEach` `video = fakeVideo(); services.video = video.service;`. Mock and import:

```ts
vi.mock("@/server/video", async (original) => ({
  ...(await original<object>()),
  getVideoService: () => services.video,
}));

import { VideoError, type FilePart } from "@/server/video/types";
import { fakeVideo } from "../../../../test/fixtures/fake-video";
import { GET as getVideo } from "./videos/[slug]/route";
```

```ts
describe("videos", () => {
  const download = (slug: string, headers?: HeadersInit) =>
    getVideo(request(headers), { params: Promise.resolve({ slug }) });

  async function makeVideo(slug: string, extra: object = {}) {
    const category = await db.category.create({ data: { name: slug, slug } });
    await db.title.create({
      data: {
        type: "VIDEO",
        name: slug,
        slug,
        ...PUBLISHED,
        categoryId: category.id,
        ...extra,
        video: { create: { status: "READY", bunnyVideoId: `id-${slug}` } },
      },
    });
  }
  const setFile = (slug: string, open: (part?: FilePart) => Response) =>
    video.mp4s.set(`id-${slug}`, { height: 720, open });

  it("refuses nobody and a friend without the permission", async () => {
    await makeVideo("clip");
    setFile("clip", () => new Response("mp4"));
    expect((await download("clip")).status).toBe(401);
    await as("not allowed");
    expect((await download("clip")).status).toBe(403);
  });

  it("sends the file under the title's name and hides the provider", async () => {
    await makeVideo("clip");
    setFile(
      "clip",
      () =>
        new Response("mp4", {
          headers: {
            "content-length": "3",
            "accept-ranges": "bytes",
            etag: '"1"',
            server: "BunnyCDN",
            "cdn-pullzone": "42",
          },
        }),
    );
    await as("allowed");
    const response = await download("clip");
    expect(response.status).toBe(200);
    expect(Object.fromEntries(response.headers)).toEqual({
      "accept-ranges": "bytes",
      "cache-control": "private, no-store",
      "content-disposition": 'attachment; filename="clip.mp4"',
      "content-length": "3",
      "content-type": "video/mp4",
      etag: '"1"',
      "x-content-type-options": "nosniff",
    });
    expect(await response.text()).toBe("mp4");
  });

  it("continues where a download stopped", async () => {
    await makeVideo("clip");
    const open = vi.fn(
      () =>
        new Response("4", {
          status: 206,
          headers: { "content-range": "bytes 3-3/4" },
        }),
    );
    setFile("clip", open);
    await as("allowed");
    const response = await download("clip", {
      range: "bytes=3-",
      "if-range": '"1"',
    });
    expect(open).toHaveBeenCalledWith({ range: "bytes=3-", ifRange: '"1"' });
    expect(response.status).toBe(206);
    expect(response.headers.get("content-range")).toBe("bytes 3-3/4");
  });

  it("answers 404 without an MP4, and for a draft unless it is the ADMIN", async () => {
    await makeVideo("clip");
    await makeVideo("draft", { status: "DRAFT" });
    setFile("draft", () => new Response("mp4"));
    await as("allowed");
    for (const slug of ["clip", "draft", "missing", "Not a slug"]) {
      expect((await download(slug)).status, slug).toBe(404);
    }
    await as("ADMIN");
    expect((await download("draft")).status).toBe(200);
  });

  it("answers 503 when the provider cannot be reached", async () => {
    await makeVideo("clip");
    setFile("clip", () => {
      throw new VideoError("network error");
    });
    await as("allowed");
    expect((await download("clip")).status).toBe(503);
  });

  it("gives a friend 30 requests an hour", async () => {
    await makeVideo("clip");
    setFile("clip", () => new Response("mp4"));
    await as("allowed");
    for (let n = 0; n < 30; n++) {
      expect((await download("clip")).status).toBe(200);
    }
    expect((await download("clip")).status).toBe(429);
  });
});
```

Run: `pnpm test:db src/app/api/downloads/downloads.db.test.ts`
Expected: FAIL, the video route does not exist.

- [ ] **Step 6: Write the route**

`src/app/api/downloads/videos/[slug]/route.ts`:

```ts
import { slug as slugInput } from "@/lib/catalog-schemas";
import { requireDownloader } from "@/server/auth/require";
import { db } from "@/server/db/client";
import { fileHeaders, refuse, unavailable } from "@/server/downloads/answers";
import { findVideo } from "@/server/downloads/find";
import { countDownload } from "@/server/downloads/limits";
import { getVideoService } from "@/server/video";

/** What a browser needs to show progress and to continue after a break. */
const PASSED_ON = [
  "accept-ranges",
  "content-length",
  "content-range",
  "etag",
  "last-modified",
];

/** A video as an MP4 file, passed on from the provider without storing it. */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ slug: string }> },
): Promise<Response> {
  const user = await requireDownloader();
  if (user instanceof Response) return user;
  const input = slugInput.safeParse((await params).slug);
  const video = input.success ? await findVideo(input.data, user, db) : null;
  if (!video) return refuse(404);
  // Before the provider is asked, so the limit also protects it.
  const limited = countDownload("video", user);
  if (limited) return limited;
  try {
    const file = await getVideoService().openMp4(video.videoId, {
      range: request.headers.get("range"),
      ifRange: request.headers.get("if-range"),
    });
    if (!file) return refuse(404);
    const headers = new Headers(fileHeaders(`${video.slug}.mp4`, "video/mp4"));
    for (const name of PASSED_ON) {
      const value = file.headers.get(name);
      if (value) headers.set(name, value);
    }
    return new Response(file.body, { status: file.status, headers });
  } catch (error) {
    return unavailable("video", error);
  }
}
```

- [ ] **Step 7: Remember whether an MP4 exists**

`src/server/downloads/mp4-height.test.ts`:

```ts
import { describe, expect, it, vi } from "vitest";
import { VideoError } from "@/server/video/types";
import { createMp4Check } from "./mp4-height";

const MINUTE = 60_000;

describe("createMp4Check", () => {
  it("asks the provider once in 5 minutes for each video", async () => {
    let time = 0;
    const ask = vi.fn(async (id: string) => (id === "a" ? 720 : null));
    const check = createMp4Check(ask, () => time);
    expect([await check("a"), await check("a"), await check("b")]).toEqual([
      720,
      720,
      null,
    ]);
    await check("b");
    expect(ask).toHaveBeenCalledTimes(2);
    time = 5 * MINUTE;
    await check("a");
    expect(ask).toHaveBeenCalledTimes(3);
  });

  it("says no when the provider cannot be reached, and asks again", async () => {
    const ask = vi
      .fn<(id: string) => Promise<number | null>>()
      .mockRejectedValueOnce(new VideoError("network error"))
      .mockResolvedValue(720);
    const check = createMp4Check(ask);
    expect(await check("a")).toBeNull();
    expect(await check("a")).toBe(720);
  });

  it("does not hide a bug", async () => {
    const check = createMp4Check(() => Promise.reject(new TypeError("bug")));
    await expect(check("a")).rejects.toThrow(TypeError);
  });
});
```

`src/server/downloads/mp4-height.ts`:

```ts
import "server-only";
import { log } from "@/server/log";
import { getVideoService, VideoError } from "@/server/video";

const REMEMBER_MS = 5 * 60_000;
/** Far more videos than the site has; only stops endless growth. */
const MAX_REMEMBERED = 1000;

type Ask = (videoId: string) => Promise<number | null>;

/** Asks through `ask` and remembers each answer for 5 minutes. */
export function createMp4Check(ask: Ask, now: () => number = Date.now): Ask {
  const known = new Map<string, { height: number | null; until: number }>();
  return async (videoId) => {
    const remembered = known.get(videoId);
    if (remembered && remembered.until > now()) return remembered.height;
    try {
      const height = await ask(videoId);
      if (known.size >= MAX_REMEMBERED) known.clear();
      known.set(videoId, { height, until: now() + REMEMBER_MS });
      return height;
    } catch (error) {
      if (!(error instanceof VideoError)) throw error;
      log.warn("download.mp4_check_failed", { videoId, error });
      return null;
    }
  };
}

/**
 * Height of a video's MP4 file, for the button's label. `null` when there is
 * none or the provider cannot be asked; the page works either way.
 */
export const mp4Height = createMp4Check((videoId) =>
  getVideoService().mp4Height(videoId),
);
```

- [ ] **Step 8: Run the tests**

Run in parallel: `pnpm test:db`, `pnpm check`
Expected: PASS.

- [ ] **Step 9: Commit**

```bash
git add src test && git commit -m "feat: download a video as an MP4 file

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
```

---

### Task 4: The buttons

**Files:**
- Create: `src/components/download-link.tsx`, `src/components/video-download.tsx`, `e2e/downloads.spec.ts`
- Modify: `src/components/{photo-viewer,photo-gallery,album-details,video-details}.tsx`, `src/components/admin/{photo-review,photo-manager,photos-section,video-section}.tsx`, `src/app/(site)/titles/[slug]/page.tsx`, `src/app/admin/titles/[id]/page.tsx`, `src/app/admin/titles/[id]/preview/page.tsx`, `src/server/admin/photos.ts`, `src/messages/en.ts`, `e2e/support/people.ts`

**Interfaces:**
- Consumes: `routes.downloads`, `photoFileName`, `mp4Height`, `SessionUser.canDownload`, `addFriend`, `openPeople`, `logInElsewhere`.
- Produces: `downloadSlug?: string` on `PhotoViewer` and `PhotoGallery` (the album's slug when this account may download; without it there is no button); `DownloadLink({ href, children })`; `VideoDownload({ slug, videoId })`; e2e helper `allowDownloads(page, account)`.

- [ ] **Step 1: Write the failing e2e test**

In `e2e/support/people.ts`:

```ts
/** Turns the download permission on, on the open People page. */
export async function allowDownloads(page: Page, { email }: Account) {
  const row = page.getByRole("listitem").filter({ hasText: email });
  await row.getByRole("button", { name: peoplePage.allowDownloads }).click();
  await expect(row).toContainText(peoplePage.canDownload);
}
```

`e2e/downloads.spec.ts` runs at all three widths. It only looks at the buttons, since the seed albums have no files.

```ts
import { expect, test, type Page } from "@playwright/test";
import { messages } from "../src/messages/en";
import { ADMIN_STATE, LOGGED_OUT_STATE } from "./support/accounts";
import {
  addFriendHere,
  allowDownloads,
  logInElsewhere,
  openPeople,
} from "./support/people";

const ALBUM = "harbor-at-first-light";
const VIDEO = "behind-the-pages";
const ADDRESSES = [
  `/api/downloads/albums/${ALBUM}`,
  `/api/downloads/videos/${VIDEO}`,
  "/api/downloads/photos/any",
];

const albumLink = (page: Page) =>
  page.getByRole("link", { name: messages.album.download });
const videoLink = (page: Page) =>
  page.getByRole("link", { name: `${messages.watch.download} (720p)` });
const photoButton = (page: Page) =>
  page.getByRole("button", { name: messages.album.viewer.download });

const overflow = (page: Page) =>
  page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );

test("without the permission there are no buttons, and the server refuses", async ({
  page,
}) => {
  await page.goto(`/titles/${ALBUM}#photo-1`);
  await expect(
    page.getByRole("button", { name: messages.album.viewer.close }),
  ).toBeVisible();
  await expect(photoButton(page)).toHaveCount(0);
  await expect(page.locator('a[href*="/api/downloads/"]')).toHaveCount(0);

  await page.goto(`/titles/${VIDEO}`);
  await expect(page.locator("iframe")).toBeVisible();
  await expect(page.locator('a[href*="/api/downloads/"]')).toHaveCount(0);

  for (const address of ADDRESSES) {
    const response = await page.request.get(address);
    expect(response.status(), address).toBe(403);
    expect(await response.text()).toBe(messages.download.notAllowed);
  }
});

test("the owner allows a friend, whose buttons appear and fit", async ({
  browser,
}) => {
  const owner = await browser.newContext({ storageState: ADMIN_STATE });
  const people = await owner.newPage();
  await openPeople(people);
  const friend = await addFriendHere(people, "Downloads");
  const page = await logInElsewhere(browser, friend);
  await page.goto(`/titles/${ALBUM}`);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(albumLink(page)).toHaveCount(0);

  await allowDownloads(people, friend);
  expect(await overflow(people)).toBeLessThanOrEqual(0);

  await page.reload();
  await expect(albumLink(page)).toBeVisible();
  expect(await overflow(page)).toBeLessThanOrEqual(0);

  await page.goto(`/titles/${VIDEO}`);
  await expect(videoLink(page)).toBeVisible();
  expect(await overflow(page)).toBeLessThanOrEqual(0);

  await page.goto(`/titles/${ALBUM}#photo-1`);
  await expect(photoButton(page)).toBeInViewport({ ratio: 1 });
  await expect(
    page.getByRole("button", { name: messages.album.viewer.close }),
  ).toBeInViewport({ ratio: 1 });
  await page.context().close();
  await owner.close();
});

test.describe("logged out", () => {
  test.use({ storageState: LOGGED_OUT_STATE });

  test("downloads answer 401", async ({ page }) => {
    for (const address of ADDRESSES) {
      const response = await page.request.get(address, { maxRedirects: 0 });
      expect(response.status(), address).toBe(401);
    }
  });
});
```

`logInElsewhere` opens a context without the project's width, so give it one: in `e2e/support/people.ts` add an optional third parameter `viewport?: { width: number; height: number } | null` passed to `browser.newContext({ storageState: LOGGED_OUT_STATE, ...(viewport ? { viewport } : {}) })`. In this test take `viewport` from the fixtures, pass it, and use it for the owner's context too.

Run: `pnpm exec playwright test e2e/downloads.spec.ts --project=w360 --workers=2`
Expected: the second test FAILS: `messages.album.download` does not exist yet and there is no link.

- [ ] **Step 2: Texts**

In `src/messages/en.ts`: `watch.download: "Download video"`, `album.download: "Download album"`, `album.viewer.download: "Download photo"`. Replace the second Terms paragraph:

```ts
      "Please do not share the account or repost the content elsewhere. Download only if the owner has allowed it for your account.",
```

- [ ] **Step 3: The link and the video button**

`src/components/download-link.tsx`:

```tsx
import { Download } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * A link to a file. A plain `<a>`: a `<Link>` would download it while
 * prefetching. Without `download`, so a refusal shows its text.
 */
export function DownloadLink({
  href,
  children,
}: {
  /** From `routes.downloads`. */
  href: string;
  children: React.ReactNode;
}) {
  return (
    <a
      href={href}
      className={cn(
        buttonVariants({ variant: "outline", size: "lg" }),
        "h-11 self-start px-4",
      )}
    >
      <Download aria-hidden="true" />
      {children}
    </a>
  );
}
```

`src/components/video-download.tsx`:

```tsx
import { Suspense } from "react";
import { DownloadLink } from "@/components/download-link";
import { routes } from "@/lib/routes";
import { messages } from "@/messages/en";
import { mp4Height } from "@/server/downloads/mp4-height";

type Props = {
  slug: string;
  /** The provider's id. It stays on the server. */
  videoId: string;
};

async function Mp4Link({ slug, videoId }: Props) {
  const height = await mp4Height(videoId);
  if (!height) return null;
  return (
    <DownloadLink href={routes.downloads.video(slug)}>
      {messages.watch.download} ({height}p)
    </DownloadLink>
  );
}

/**
 * The download button of a video that has an MP4 file. Render it only for an
 * account that may download. The page does not wait for the provider's answer;
 * the empty box keeps the place, so nothing below it moves.
 */
export function VideoDownload(props: Props) {
  return (
    <Suspense fallback={<div className="h-11" />}>
      <Mp4Link {...props} />
    </Suspense>
  );
}
```

- [ ] **Step 4: The button in the full-screen view**

`src/components/photo-viewer.tsx`:

```tsx
import Download from "yet-another-react-lightbox/plugins/download";
import { photoFileName } from "@/lib/download-names";
import { routes } from "@/lib/routes";

// In LABELS:
  Download: text.download,

const PLUGINS = [Counter, Zoom];
const PLUGINS_WITH_DOWNLOAD = [Counter, Download, Zoom];

// New prop, after `ownerOnly`:
  /** The album's slug when this account may download; otherwise no button. */
  downloadSlug?: string;

// In the slides:
      photos.map(({ id, imageKey, width, height }, i) => ({
        src: titleImageUrl({ ownerOnly }, imageKey),
        alt: `${albumName}, ${messages.album.photo} ${i + 1}`,
        width,
        height,
        ...(downloadSlug
          ? {
              download: {
                url: routes.downloads.photo(id),
                filename: photoFileName(downloadSlug, i + 1),
              },
            }
          : {}),
      })),
    [albumName, photos, ownerOnly, downloadSlug],

// On <Lightbox>:
      plugins={downloadSlug ? PLUGINS_WITH_DOWNLOAD : PLUGINS}
```

`PhotoGallery` gets the same optional prop and passes it to `PhotoViewer`.

- [ ] **Step 5: Reader pages**

`src/app/(site)/titles/[slug]/page.tsx`:

```tsx
  const user = await requireUser(routes.title(slug));
  const account = progressAccount(user);
```

Pass `canDownload={user.canDownload}` to `VideoDetails` and `AlbumDetails`; both get the prop `/** This account may download. */ canDownload: boolean;`.

`AlbumDetails`, as the last child of the header's inner `<div>`, and on the gallery:

```tsx
          {canDownload && title.photos.length > 0 ? (
            <div className="mt-6 flex">
              <DownloadLink href={routes.downloads.album(title.slug)}>
                {messages.album.download}
              </DownloadLink>
            </div>
          ) : null}
```

```tsx
        <PhotoGallery
          albumName={title.name}
          photos={title.photos}
          downloadSlug={canDownload ? title.slug : undefined}
        />
```

`VideoDetails`, after the `<div>` with the length, age rating and category:

```tsx
        {canDownload && title.videoId ? (
          <VideoDownload slug={title.slug} videoId={title.videoId} />
        ) : null}
```

- [ ] **Step 6: Admin pages**

The `ADMIN` always may download, so these need no check beyond `requireAdmin()`.

- `getAlbumPreview` in `src/server/admin/photos.ts` also selects `slug: true`. The preview page passes `downloadSlug={album.slug}` to `PhotoGallery` and to `PageHeading`:

```tsx
        action={
          <DownloadLink href={routes.downloads.album(album.slug)}>
            {messages.album.download}
          </DownloadLink>
        }
```

- `PhotosSection`, `PhotoManager` and `PhotoReview` each get `/** For the names of downloaded photos. */ slug: string;` and pass it down; `PhotoReview` gives it to `PhotoViewer` as `downloadSlug={slug}`. The edit page passes `slug={title.slug}`.
- `VideoSection` gets `slug: string`, and shows this under its `VideoPlayer`, inside the preview `Panel`:

```tsx
          <VideoDownload slug={slug} videoId={bunnyVideoId} />
```

- [ ] **Step 7: Run the tests**

Run in parallel: `pnpm check` and, separately from `test:db`, `pnpm exec playwright test e2e/downloads.spec.ts e2e/albums.spec.ts e2e/watch.spec.ts e2e/people.spec.ts --project=w360 --workers=2`
Expected: PASS. Then look at screenshots of the album page, the video page, the viewer and the People page at 360, 768 and 1280 px.

- [ ] **Step 8: Commit**

```bash
git add src e2e && git commit -m "feat: show download buttons to accounts that may download

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
```

---

### Task 5: Real downloads end to end, and the documents

**Files:**
- Create: `e2e/support/albums.ts`, `e2e/admin-downloads.spec.ts`
- Modify: `e2e/admin-albums.spec.ts`, `playwright.config.ts`, `docs/bunny-setup.md`, `docs/deploy.md`, `CLAUDE.md`, `PLAN.md`

**Interfaces:**
- Consumes: everything above, `readZip`.
- Produces: `createAlbum(page, base, info)`, `pickPhotos(page, ...files)`, `photoThumbs(page)` in `e2e/support/albums.ts`.

- [ ] **Step 1: Share the album helpers**

Move `createAlbum`, `fixture`, `pick` (as `pickPhotos`) and `thumbs` (as `photoThumbs`) from `e2e/admin-albums.spec.ts` to `e2e/support/albums.ts` without changing what they do, and import them there (`import { pickPhotos as pick, photoThumbs as thumbs, createAlbum } from "./support/albums"`). Playwright does not allow one spec to import another.

In `playwright.config.ts`: `const ADMIN_CONTENT = /admin-(albums|comics|video|import|downloads)\.spec\.ts/;`

- [ ] **Step 2: Write the test**

`e2e/admin-downloads.spec.ts`:

```ts
import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import sharp from "sharp";
import { slugify } from "../src/lib/slug";
import { messages } from "../src/messages/en";
import { readZip } from "../test/fixtures/read-zip";
import { createAlbum, photoThumbs, pickPhotos } from "./support/albums";
import {
  addFriendHere,
  allowDownloads,
  logInElsewhere,
  openPeople,
} from "./support/people";

const { admin } = messages;
const PROCESSING_TIMEOUT_MS = 30_000;
test.describe.configure({ timeout: 90_000 });

/** Does something that starts a download, and reads the file. */
async function downloaded(page: Page, act: () => Promise<void>) {
  const started = page.waitForEvent("download");
  await act();
  const download = await started;
  return {
    name: download.suggestedFilename(),
    data: await readFile(await download.path()),
  };
}

const widthOf = async (data: Buffer) => (await sharp(data).metadata()).width;

test("a draft for the owner, then an album, a photo and a video for a friend", async ({
  page,
  browser,
}, testInfo) => {
  const name = await createAlbum(page, "E2E Take Home", testInfo);
  const slug = slugify(name);
  const editPage = page.url();
  // The fixtures differ in width, so the widths tell the photos apart.
  await pickPhotos(page, "3.png", "1.png", "2.png");
  await expect(photoThumbs(page)).toHaveCount(3, {
    timeout: PROCESSING_TIMEOUT_MS,
  });

  const albumLink = (on: Page) =>
    on.getByRole("link", { name: messages.album.download });
  const checkAlbum = async (on: Page) => {
    const zip = await downloaded(on, () => albumLink(on).click());
    expect(zip.name).toBe(`${slug}.zip`);
    const files = readZip(zip.data);
    expect(files.map((file) => file.name)).toEqual([
      `${slug}-001.webp`,
      `${slug}-002.webp`,
      `${slug}-003.webp`,
    ]);
    expect(
      await Promise.all(files.map((file) => widthOf(file.data))),
    ).toEqual([1700, 1100, 1400]);
  };

  // Not published yet: the owner can download it.
  await page.getByRole("link", { name: admin.photos.preview }).click();
  await checkAlbum(page);

  await page.goto(editPage);
  await page.getByRole("button", { name: admin.publish, exact: true }).click();
  await expect(
    page.getByRole("button", { name: admin.unpublish }),
  ).toBeVisible();

  await openPeople(page);
  const friend = await addFriendHere(page, "Take Home");
  await allowDownloads(page, friend);
  const friendPage = await logInElsewhere(browser, friend);
  await friendPage.goto(`/titles/${slug}`);
  await checkAlbum(friendPage);

  await friendPage.goto(`/titles/${slug}#photo-2`);
  const photo = await downloaded(friendPage, () =>
    friendPage
      .getByRole("button", { name: messages.album.viewer.download })
      .click(),
  );
  expect(photo.name).toBe(`${slug}-002.webp`);
  expect(await widthOf(photo.data)).toBe(1100);

  await friendPage.goto("/titles/behind-the-pages");
  const video = await downloaded(friendPage, () =>
    friendPage
      .getByRole("link", { name: `${messages.watch.download} (720p)` })
      .click(),
  );
  expect(video.name).toBe("behind-the-pages.mp4");
  expect(video.data.length).toBe(1024);

  // Taken away while the page is still open: the old button is refused.
  await friendPage.goto(`/titles/${slug}`);
  await expect(albumLink(friendPage)).toBeVisible();
  const row = page.getByRole("listitem").filter({ hasText: friend.email });
  await row
    .getByRole("button", { name: admin.peoplePage.stopDownloads })
    .click();
  await expect(row).not.toContainText(admin.peoplePage.canDownload);
  await albumLink(friendPage).click();
  await expect(
    friendPage.getByText(messages.download.notAllowed),
  ).toBeVisible();
  await friendPage.goBack();
  await friendPage.reload();
  await expect(
    friendPage.getByRole("heading", { level: 1 }),
  ).toHaveText(name);
  await expect(albumLink(friendPage)).toHaveCount(0);
  await friendPage.context().close();
});
```

- [ ] **Step 3: Run it**

Make a temporary config in the repo root where `admin-content` depends only on `setup`, run `pnpm exec playwright test -c playwright.tmp.config.ts --project=admin-content admin-downloads admin-albums --workers=2`, then remove the config.
Expected: PASS.

- [ ] **Step 4: Documents**

`docs/bunny-setup.md`, section 3, replace two rows:

```markdown
| MP4 fallback | on | Makes the files behind "Download video". Adds storage. Off means no download button |
| Keep original files | on, if you may need to encode again | Needed to make MP4 files for a video later, and is stored and billed |
```

and add after the table:

```markdown
### Downloads for videos uploaded before MP4 fallback was on

MP4 files are made only while encoding, so these videos have no download button yet ([MP4 downloads](https://bunny.net/docs/stream/mp4-downloads.md), read on 2026-12-26).

- **The original file was kept:** encode the video again with Bunny's [Reencode Video](https://bunny.net/docs/api-reference/stream/manage-videos/reencode-video.md) request. Try one video first and play it on the site meanwhile: Bunny does not say whether it stays playable. The site keeps showing it as published.
- **It was not kept:** Bunny answers `400 Original file is missing`. Unpublish the video, upload it again and publish it.

The site notices new MP4 files within 5 minutes.
```

In section 7 add a step: "Download a video as an account that may. Turn the network off and on halfway: the browser should be able to continue. Bunny does not promise this for MP4 files; if it cannot, the download starts again."

`docs/deploy.md`, section 6, after the paragraph about adding accounts:

```markdown
A new account can look but not download. **Allow downloads** on the People page lets that friend download photos, albums and videos; **Stop downloads** takes it back at once. The owner's account always can.
```

Next to the caps in the same file: "Album downloads read from B2 directly, so many of them count toward the download cap ([b2-setup.md](b2-setup.md) section 9)."

`CLAUDE.md`, in "Security rules" after the line about accounts:

```markdown
- Downloads need `requireDownloader`: the `ADMIN` always may, a `READER` only with `canDownload`. Link to them with a plain `<a>`, never `<Link>`, which would prefetch the file.
```

`PLAN.md`: a "Phase 12: Downloads" section after Phase 11 in the same form, with links to the spec and this plan, the tasks, the measured test numbers, and these notes: the next deployment needs `prisma migrate deploy`, which `deploy/update.sh` runs; the owner then turns on MP4 fallback, gives the permission to friends, and tries a photo, an album and a video on a real iPhone and Android phone, also from the home screen icon. In the risks table change "a `READER` can only read" to "a `READER` can only read, and download if allowed".

- [ ] **Step 5: Run everything**

In parallel: `pnpm lint`, `pnpm typecheck`, `pnpm format:check`, `pnpm test`, `pnpm test:db`. After `test:db` has ended, the whole e2e suite in the background with the temporary config, one project after the other (`w360`, `w768`, `w1280`, `admin-content`) with `--workers=2`. Then `NEXT_DIST_DIR=.next-e2e pnpm build`, since the routes and Suspense parts must also pass the production build. The separate folder keeps the owner's running `pnpm dev` intact.
Expected: everything passes. Report the real numbers, and any test that needed a retry.

- [ ] **Step 6: Commit**

```bash
git add e2e playwright.config.ts docs CLAUDE.md PLAN.md && git commit -m "test: download real files end to end, and document phase 12

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
```

Stop here and wait for the owner's approval before merging, pushing or deploying.

---

## Spec coverage

| Spec section | Task |
|---|---|
| 3 Who may download | 1 (switch), 2 and 3 (routes), 4 (buttons) |
| 4 What the user sees, Terms sentence | 4 |
| 5 Addresses, order of checks, limits, headers | 2, 3 |
| 6 ZIP, MP4, idle limit, 5-minute memory | 2, 3 |
| 7 Data | 1 |
| 9 Owner's steps, 10 Costs | 5 |
| 11 Tests | in every task; real files in 5 |

One small difference from the spec's order of checks: a video request is counted before Bunny is asked whether an MP4 exists, so that the limit also protects Bunny. An account over its limit therefore gets 429, not 404, for a video without an MP4.
