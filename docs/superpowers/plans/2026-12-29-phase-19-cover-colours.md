# Phase 19: Colours From the Cover Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Pages and cards draw the light behind them from three stored colours of the cover, so it is there with the first text and nothing has to be blurred.

**Architecture:** One background job reads three colours from the picture a title shows and saves them together with that picture's key. The catalog hands them to pages only while the key still matches, already dark enough for text. One CSS class draws the gradient from three variables.

**Tech Stack:** Next.js 16.5 (App Router), React 19.3, Tailwind CSS 4.3, Prisma 7.10 with PostgreSQL 19, `sharp` 0.35, Vitest, Playwright 1.66. No new dependency.

**Spec:** `docs/superpowers/specs/2026-12-29-cover-colours-design.md`

## Global Constraints

- Colours count only while `coverColorsKey` is the key of the cover the title shows now.
- Only `src/server/jobs/cover-colors.ts` writes `coverColors` and `coverColorsKey`. The two exceptions make sample data: `prisma/seed-core.ts` and `scripts/draw-covers.ts`.
- The light on a page has a luminance of at most 0.10. Black and white covers give grey light.
- `coverColors` and `coverColorsKey` never leave the server. Pages get `light`.
- Readers get colours only through the catalog queries, which return only published titles.
- Logs hold title ids and numbers, no names.
- The migration only adds two columns and a CHECK. No new dependency, no new environment variable, no change of the security policy.
- Nothing new moves. The rules for motion of phase 18 stay.
- No `any`. Code, comments and commits are in English.
- The repository is public: no domain, address, email or key in code, tests or commits.
- Nothing is pushed. A push to `main` updates the live site and needs the owner's OK.

## How this plan was checked

All code below was tried on 2026-12-29 in a throwaway copy. Then this file was followed step by step in a clean checkout, with the code taken from the file itself. The result was the same code.

- Every "make sure it fails" step fails as written, and every "run again" step passes.
- Lint, types, formatting and 757 unit tests pass, all 403 database tests pass, and the production build works. The colour maths is not in the browser bundle.
- On the first version, 349 browser tests for readers passed. The only failure was the new test itself, at the sample album: its photos are drawings, not files. The seed now gives these albums their colours. The four tests of `admin-cover.spec.ts` passed after that.
- `scripts/check-look.ts`: every text has at least 5.2 : 1 on white and yellow covers, and 95% of the frames take at most 16.8 ms at a quarter of the processor speed.
- With the colours of 17 sample covers emptied, the job had read them all again on its next turn.
- Not run when this was written: the whole browser suite in one go, a real phone, and real covers. The suite ran in task 6: 381 passed, none failed.
- Added while building, and not in the tasks below: `src/server/rate-limit/request-limit.ts` no longer limits this computer outside production. Next fills in `X-Forwarded-For` itself, so all browser tests shared 120 actions a minute, and four admin tests failed when the suite ran fast.
- A Mac on battery falls asleep during long tests, and then tests fail after minutes of waiting. Put `caffeinate -i` in front of the browser suite.

## Things that are easy to get wrong

- **`bg-card` and other background utilities win over a class in `@layer components`.** So `cover-light` sets only `background-image`, and its ground colour is a gradient from one colour to the same colour.
- **A CSS variable that is not set makes the whole `background-image` invalid**, and then nothing is drawn. That is wanted: without colours the box keeps its plain background, and no component needs a condition.
- **An album has no `coverKey` until the owner chooses one.** Always ask `titlePictures` which picture is shown, never `title.coverKey`.
- **`next dev` and `next start` run `src/instrumentation.ts` first**, which reads the database. An empty database stops the server, so run `e2e/prepare-database.ts` once before the first browser test.
- **Naming an admin file runs every reader test at all three widths first**, about five minutes. Naming a reader file together with `--project=w360` runs only that file and the logins. `--no-deps` does not help: the setup makes new passwords every time, and the saved logins stop working.
- **The first photo of a sample album is a drawing, not a file.** The job tries it three times, logs `not_found` and stops. That happens only with sample data.
- **The job runs once a minute.** A test that waits for colours goes through an admin action, which asks for them at once.

## Files

| File | Change |
|---|---|
| `src/lib/oklab.ts` (new) | Colour maths: OKLab, luminance, hex |
| `src/lib/cover-light.ts` (new) | Turns stored colours into light that text can stand on |
| `src/server/images/read-colors.ts` (new) | Reads three colours from a picture |
| `prisma/schema.prisma`, `prisma/migrations/20261229120000_cover_colours` (new) | Two columns and a CHECK |
| `src/lib/album-art.ts` | `titlePictures` says which picture is shown; `cardArt` adds its light |
| `src/lib/{catalog-schemas,card-title}.ts`, `src/server/admin/titles.ts`, `src/components/recent-row.tsx` | Carry `light` |
| `src/server/jobs/cover-colors.ts` (new) | The job, the only writer |
| `src/server/jobs/enqueue.ts`, `src/instrumentation.ts`, `src/app/admin/{albums,titles}/actions.ts` | Start the job |
| `src/app/globals.css`, `src/components/light-style.ts` (new) | Draw the light |
| `src/components/{title-backdrop,title-cover,frame-art}.tsx` | Use it instead of a blur |
| `prisma/seed-core.ts` | Sample albums with colours, since their photos are drawings and not files |
| `scripts/{draw-covers,check-look}.ts` | Sample covers with colours; contrast on the brightest covers |

The diffs below are real patches that leave out changes of indentation. Save one to a file and apply it with `git apply --ignore-whitespace <file>`, then run `pnpm exec prettier --write` on the files it names (`pnpm exec prisma format` for the schema).

## Before Task 1

The project folder lies in iCloud, which makes copies of files while a server runs. Work in a worktree outside it, with two databases of its own: one for the database tests and the sample site, one for the browser tests.

```bash
git worktree add ~/code/own_space-phase-19 -b phase-19-build phase-19-cover-colours
docker exec own_space-db-1 createdb -U app comic_video_phase19_test
docker exec own_space-db-1 createdb -U app comic_video_phase19_e2e_test
cd ~/code/own_space-phase-19 && cp .env.example .env && pnpm install --frozen-lockfile
```

In `.env`: `DATABASE_URL` and `TEST_DATABASE_URL` both name `comic_video_phase19_test`, `STORAGE_DRIVER=local`, `VIDEO_DRIVER=local`, `APP_ORIGIN=http://localhost:3300`, `NEXT_PUBLIC_CDN_URL=http://localhost:3300/dev-storage/public` and a random `SESSION_SECRET` (`openssl rand -base64 48`). Never point them at the owner's database.

For browser tests, put the second database in front of the command. The rest of this plan writes `E2E_DB` for it:

```bash
export E2E_DB="$(sed -n 's/^TEST_DATABASE_URL=//p' .env | sed 's/phase19_test/phase19_e2e_test/')"
```

---

### Task 1: Three colours from a picture, and light from colours

**Files:**
- Create: `src/lib/oklab.ts`, `src/lib/cover-light.ts`, `src/server/images/read-colors.ts`
- Test: `src/lib/oklab.test.ts`, `src/lib/cover-light.test.ts`, `src/server/images/read-colors.test.ts`

**Interfaces:**
- Consumes: `openUpright(input)` and `toImageError(error)` from `src/server/images/convert.ts`; `pickPalette(seed)` from `src/lib/cover-palette.ts`.
- Produces from `@/lib/oklab`: `type Lab`, `type Rgb`, `luminance(rgb)`, `toLab(rgb)`, `toRgb(lab): Rgb | null`, `chroma(lab)`, `toHex(rgb)`, `fromHex(hex)`.
- Produces from `@/lib/cover-light`: `type CoverLight = readonly [string, string, string]`, `COVER_COLOR_COUNT`, `MAX_LUMINANCE`, `toLight(hex): string`, `coverLight({ slug, coverKey, coverColors, coverColorsKey }): CoverLight | null`.
- Produces from `@/server/images/read-colors`: `readCoverColors(input: Buffer): Promise<string[]>`, three hex colours. Throws `ImageError`.

- [x] **Step 1: Write the failing tests**

`src/lib/oklab.test.ts`

```ts
import { describe, expect, it } from "vitest";
import { chroma, fromHex, luminance, toHex, toLab, toRgb } from "./oklab";

const COLOURS = ["#000000", "#ffffff", "#ff0000", "#00ffd0", "#89433d"];

describe("oklab", () => {
  it.each(COLOURS)("brings %s back unchanged", (hex) => {
    expect(toHex(toRgb(toLab(fromHex(hex)))!)).toBe(hex);
  });

  it("knows the ends of the scale", () => {
    expect(toLab([255, 255, 255])[0]).toBeCloseTo(1, 3);
    expect(chroma(toLab([128, 128, 128]))).toBeCloseTo(0, 3);
    expect(chroma(toLab([255, 0, 0]))).toBeGreaterThan(0.2);
    expect(luminance([255, 255, 255])).toBeCloseTo(1, 5);
    expect(luminance([0, 0, 0])).toBe(0);
  });

  it("refuses a colour that no screen can show", () => {
    expect(toRgb([0.4, 0.4, 0])).toBeNull();
  });
});
```

`src/lib/cover-light.test.ts`

```ts
import { describe, expect, it } from "vitest";
import { coverLight, MAX_LUMINANCE, toLight } from "./cover-light";
import { chroma, fromHex, luminance, toHex, toLab } from "./oklab";

const STEPS = [0, 32, 64, 96, 128, 160, 192, 224, 255];

describe("toLight", () => {
  it("keeps every colour dark enough for text", () => {
    const tooBright: string[] = [];
    for (const r of STEPS)
      for (const g of STEPS)
        for (const b of STEPS) {
          const hex = toHex([r, g, b]);
          if (luminance(fromHex(toLight(hex))) > MAX_LUMINANCE) {
            tooBright.push(hex);
          }
        }
    expect(tooBright).toEqual([]);
  });

  it("gives a dark cover some light", () => {
    expect(luminance(fromHex(toLight("#050b22")))).toBeGreaterThan(
      luminance(fromHex("#050b22")),
    );
  });

  it.each(["#000000", "#808080", "#ffffff"])("keeps %s grey", (hex) => {
    expect(chroma(toLab(fromHex(toLight(hex))))).toBeLessThan(0.01);
  });

  it("keeps the hue", () => {
    const hue = (hex: string) => {
      const [, a, b] = toLab(fromHex(hex));
      return Math.atan2(b, a);
    };
    for (const hex of ["#d8102a", "#2f7f7a", "#3a6ea5"]) {
      expect(hue(toLight(hex))).toBeCloseTo(hue(hex), 1);
    }
  });
});

describe("coverLight", () => {
  const title = {
    slug: "a",
    coverKey: "covers/a/1.webp",
    coverColors: ["#d8102a", "#2f7f7a", "#3a6ea5"],
    coverColorsKey: "covers/a/1.webp",
  };

  it("uses the colours of the cover that is shown", () => {
    expect(coverLight(title)).toEqual([
      toLight("#d8102a"),
      toLight("#2f7f7a"),
      toLight("#3a6ea5"),
    ]);
  });

  it("does not use the colours of another picture", () => {
    expect(coverLight({ ...title, coverKey: "covers/a/2.webp" })).toBeNull();
    expect(
      coverLight({ ...title, coverColors: [], coverColorsKey: null }),
    ).toBeNull();
  });

  it("takes the colours of the generated cover when there is none", () => {
    const none = { ...title, coverKey: null };
    expect(coverLight(none)).toHaveLength(3);
    // Also when colours of a deleted cover are still there.
    expect(coverLight(none)).toEqual(
      coverLight({ ...none, coverColors: [], coverColorsKey: null }),
    );
  });
});
```

`src/server/images/read-colors.test.ts`

```ts
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { chroma, fromHex, toLab } from "@/lib/oklab";
import { ImageError } from "./convert";
import { readCoverColors } from "./read-colors";

type Part = [x: number, y: number, w: number, h: number, colour: string];

/** A picture on one background with coloured rectangles on it. */
function draw(
  width: number,
  height: number,
  background: string,
  parts: Part[],
) {
  return sharp({ create: { width, height, channels: 4, background } })
    .composite(
      parts.map(([left, top, w, h, colour]) => ({
        input: {
          create: { width: w, height: h, channels: 4, background: colour },
        },
        left,
        top,
      })),
    )
    .png()
    .toBuffer();
}

const strongest = (hex: string) => {
  const rgb = fromHex(hex);
  return (["red", "green", "blue"] as const)[rgb.indexOf(Math.max(...rgb))];
};
const strength = (hex: string) => chroma(toLab(fromHex(hex)));

describe("readCoverColors", () => {
  it("reads a poster from top to bottom", async () => {
    const poster = await draw(300, 450, "#f00", [
      [0, 150, 300, 150, "#0f0"],
      [0, 300, 300, 150, "#00f"],
    ]);
    const colours = await readCoverColors(poster);
    expect(colours.map(strongest)).toEqual(["red", "green", "blue"]);
  });

  it("reads a wide picture from left to right", async () => {
    const wide = await draw(1200, 600, "#f00", [
      [400, 0, 400, 600, "#0f0"],
      [800, 0, 400, 600, "#00f"],
    ]);
    const colours = await readCoverColors(wide);
    expect(colours.map(strongest)).toEqual(["red", "green", "blue"]);
  });

  it("notices a small logo on a white cover", async () => {
    const logo = await draw(800, 1200, "#fafafa", [
      [250, 520, 300, 160, "#d8102a"],
    ]);
    const [top, middle, bottom] = await readCoverColors(logo);
    expect(strongest(middle!)).toBe("red");
    expect(strength(middle!)).toBeGreaterThan(0.08);
    expect(strength(top!)).toBeLessThan(0.01);
    expect(strength(bottom!)).toBeLessThan(0.01);
  });

  it.each(["#ffffff", "#000000", "#808080"])(
    "leaves %s as it is",
    async (c) => {
      expect(await readCoverColors(await draw(60, 90, c, []))).toEqual([
        c,
        c,
        c,
      ]);
    },
  );

  it("puts a transparent picture on the page background", async () => {
    const clear = await draw(60, 90, "#ffffff00", []);
    expect(await readCoverColors(clear)).toEqual(Array(3).fill("#0b0b0f"));
  });

  it("refuses a file that is not a picture", async () => {
    await expect(readCoverColors(Buffer.from("<html>"))).rejects.toThrow(
      ImageError,
    );
  });
});
```

- [x] **Step 2: Run them to make sure they fail**

Run: `pnpm exec vitest run --project unit src/lib/oklab.test.ts src/lib/cover-light.test.ts src/server/images/read-colors.test.ts`
Expected: 3 files fail, because the modules do not exist.

- [x] **Step 3: Write the colour maths** in `src/lib/oklab.ts`

```ts
/** Lightness 0 to 1, then two axes for the hue; far from 0 is a strong colour. */
export type Lab = readonly [lightness: number, a: number, b: number];
/** sRGB, 0 to 255. */
export type Rgb = readonly [r: number, g: number, b: number];

const toLinear = (value: number) => {
  const v = value / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
};
const fromLinear = (value: number) => {
  const v = Math.min(1, Math.max(0, value));
  return Math.round(
    255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055),
  );
};

/** WCAG relative luminance, 0 to 1. */
export const luminance = ([r, g, b]: Rgb): number =>
  0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);

/** To OKLab, where equal steps look equal (https://bottosson.github.io/posts/oklab/). */
export function toLab(rgb: Rgb): Lab {
  const [r, g, b] = [toLinear(rgb[0]), toLinear(rgb[1]), toLinear(rgb[2])];
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

/** @returns `null` for a colour that no sRGB screen can show. */
export function toRgb([lightness, a, b]: Lab): Rgb | null {
  const l = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const linear = [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ] as const;
  const tolerance = 0.0005;
  if (linear.some((v) => v < -tolerance || v > 1 + tolerance)) return null;
  return [fromLinear(linear[0]), fromLinear(linear[1]), fromLinear(linear[2])];
}

/** How strong a colour is: 0 for grey, about 0.3 for the strongest. */
export const chroma = ([, a, b]: Lab): number => Math.hypot(a, b);

export const toHex = (rgb: Rgb): string =>
  `#${rgb.map((v) => v.toString(16).padStart(2, "0")).join("")}`;

export const fromHex = (hex: string): Rgb => [
  parseInt(hex.slice(1, 3), 16),
  parseInt(hex.slice(3, 5), 16),
  parseInt(hex.slice(5, 7), 16),
];
```

- [x] **Step 4: Write the light** in `src/lib/cover-light.ts`

```ts
import { pickPalette } from "./cover-palette";
import { chroma, fromHex, luminance, toHex, toLab, toRgb } from "./oklab";

/** Three colours for the gradient of `.cover-light`: left, right, ground. */
export type CoverLight = readonly [string, string, string];

/** How many colours are read from a cover (also a database CHECK). */
export const COVER_COLOR_COUNT = 3;

/** A night scene still glows, and a white page does not dazzle. */
const MIN_LIGHTNESS = 0.3;
const MAX_LIGHTNESS = 0.5;
const DIM = 0.8;
/**
 * Text of 80% strength on this has 4.6 : 1. Mixing two colours never gives a
 * brighter one, so the limit also holds between the colours of the gradient.
 */
export const MAX_LUMINANCE = 0.1;
/** Below this a colour counts as grey and is not made stronger. */
const GREY_CHROMA = 0.02;
const MAX_CHROMA = 0.15;
const STRONGER = 1.25;
const CHROMA_STEP = 0.004;
const LIGHTNESS_STEP = 0.005;

/** A colour of a cover as light behind text. */
export function toLight(hex: string): string {
  const lab = toLab(fromHex(hex));
  const strength = chroma(lab);
  const hue = Math.atan2(lab[2], lab[1]);
  let lightness = Math.min(
    MAX_LIGHTNESS,
    Math.max(MIN_LIGHTNESS, lab[0] * DIM),
  );
  let strong =
    strength < GREY_CHROMA
      ? strength
      : Math.min(MAX_CHROMA, strength * STRONGER);
  // Ends: grey is always a real colour, and it gets darker with every step.
  for (;;) {
    const rgb = toRgb([
      lightness,
      strong * Math.cos(hue),
      strong * Math.sin(hue),
    ]);
    if (!rgb) strong = Math.max(0, strong - CHROMA_STEP);
    else if (luminance(rgb) > MAX_LUMINANCE) lightness -= LIGHTNESS_STEP;
    else return toHex(rgb);
  }
}

/**
 * The light of the cover a title shows.
 *
 * @param title.coverKey - The picture shown now; for an album, one of its photos.
 * @param title.coverColorsKey - The picture the colours were read from. They
 *   count only while both are the same.
 * @returns `null` while the colours of the cover are not known yet.
 */
export function coverLight(title: {
  slug: string;
  coverKey: string | null;
  coverColors: readonly string[];
  coverColorsKey: string | null;
}): CoverLight | null {
  if (!title.coverKey) {
    // The generated cover (`PlaceholderCover`) is drawn from these two.
    const { from, to } = pickPalette(title.slug);
    return [toLight(from), toLight(from), toLight(to)];
  }
  const [left, right, ground] = title.coverColors;
  if (title.coverColorsKey !== title.coverKey) return null;
  if (!left || !right || !ground) return null;
  return [toLight(left), toLight(right), toLight(ground)];
}
```

- [x] **Step 5: Read the colours** in `src/server/images/read-colors.ts`

```ts
import { chroma, toHex, toLab, toRgb, type Lab, type Rgb } from "@/lib/oklab";
import { COVER_COLOR_COUNT } from "@/lib/cover-light";
import { openUpright, toImageError } from "./convert";

/** Enough to see the colours. Each third of the longer side is 12 pixels. */
const LONG_EDGE = 36;
const SHORT_EDGE = 24;
/** The page behind a cover that is partly transparent (--background). */
const BEHIND = "#0b0b0f";
/** A grey pixel counts this much; a strong colour up to about ten times more. */
const GREY_WEIGHT = 0.02;

/** The average colour, in which strong colours count more than grey ones. */
function average(pixels: readonly Lab[]): string {
  let total = 0;
  const sum = [0, 0, 0] as [number, number, number];
  for (const pixel of pixels) {
    const weight = GREY_WEIGHT + chroma(pixel) ** 1.5;
    total += weight;
    pixel.forEach((value, i) => (sum[i]! += value * weight));
  }
  const mean = [sum[0] / total, sum[1] / total, sum[2] / total] as const;
  // Between real colours the average is nearly always real too; if not, grey.
  return toHex(toRgb(mean) ?? toRgb([mean[0], 0, 0])!);
}

/**
 * Three colours of a cover, one from each third of its longer side: top, middle
 * and bottom of a poster, or left, middle and right of a wide picture.
 *
 * @throws {ImageError} `invalid_type`, `decode_failed` or `too_many_pixels`.
 */
export async function readCoverColors(input: Buffer): Promise<string[]> {
  try {
    const image = openUpright(input);
    const { width, height } = (await image.metadata()).autoOrient;
    const wide = width > height;
    const size = wide
      ? { width: LONG_EDGE, height: SHORT_EDGE }
      : { width: SHORT_EDGE, height: LONG_EDGE };
    const { data, info } = await image
      .flatten({ background: BEHIND })
      .resize({ ...size, fit: "fill" })
      .toColourspace("srgb")
      .raw()
      .toBuffer({ resolveWithObject: true });

    const parts = Array.from({ length: COVER_COLOR_COUNT }, (): Lab[] => []);
    for (let i = 0; i < info.width * info.height; i++) {
      const at = i * info.channels;
      const rgb: Rgb = [data[at]!, data[at + 1]!, data[at + 2]!];
      const along = wide ? i % info.width : Math.floor(i / info.width);
      const part = Math.floor((along * COVER_COLOR_COUNT) / LONG_EDGE);
      parts[part]!.push(toLab(rgb));
    }
    return parts.map(average);
  } catch (error) {
    throw toImageError(error);
  }
}
```

- [x] **Step 6: Run the tests again**

Run: the command of step 2, then `pnpm lint && pnpm typecheck`
Expected: 24 tests pass, no lint or type error.

- [x] **Step 7: Commit**

```bash
git add src/lib/oklab* src/lib/cover-light* src/server/images/read-colors*
git commit -m "feat(covers): read three colours from a cover and make light of them"
```

---

### Task 2: Store the colours, and hand their light to pages

**Files:**
- Create: `prisma/migrations/20261229120000_cover_colours/migration.sql`
- Modify: `prisma/schema.prisma`, `prisma/seed-core.ts`, `src/lib/album-art.ts`, `src/lib/catalog-schemas.ts`, `src/lib/card-title.ts`, `src/server/admin/titles.ts`, `src/components/recent-row.tsx`
- Test: `src/lib/album-art.test.ts`, `src/lib/card-title.test.ts`, `src/server/db/constraints.db.test.ts`

**Interfaces:**
- Consumes: `coverLight`, `CoverLight`, `toLight` from task 1.
- Produces: the columns `Title.coverColors: string[]` and `Title.coverColorsKey: string | null`.
- Produces from `@/lib/album-art`: `type CoverSource`, `titlePictures(title: CoverSource): { coverKey, previewKeys }` (what `cardArt` was), and `cardArt(title)`, which now also returns `light: CoverLight | null` and needs `slug`, `coverColors` and `coverColorsKey`.
- Produces: `light: CoverLight | null` on `TitleSummary`, `TitleDetail` and `CardTitle`. The catalog queries need no change: they load all columns and spread `cardArt(row)`.

The two existing `cardArt` tests become tests of `titlePictures`, because that function now does what they check. `toCardTitle` gets the new field in its test.

- [x] **Step 1: Write the failing tests**

```diff
diff --git a/src/lib/album-art.test.ts b/src/lib/album-art.test.ts
--- a/src/lib/album-art.test.ts
+++ b/src/lib/album-art.test.ts
@@ -1,5 +1,6 @@
 import { describe, expect, it } from "vitest";
-import { albumArt, cardArt } from "./album-art";
+import { albumArt, cardArt, titlePictures } from "./album-art";
+import { toLight } from "./cover-light";
 
 describe("albumArt", () => {
   it("uses the first photo as the cover and the next two beside it", () => {
@@ -29,20 +30,43 @@ describe("albumArt", () => {
   });
 });
 
-describe("cardArt", () => {
+describe("titlePictures", () => {
   const photos = [{ thumbKey: "a" }, { thumbKey: "b" }];
 
   it("takes an album's pictures from its photos", () => {
-    expect(cardArt({ type: "ALBUM", coverKey: null, photos })).toEqual({
+    expect(titlePictures({ type: "ALBUM", coverKey: null, photos })).toEqual({
       coverKey: "a",
       previewKeys: ["b"],
     });
   });
 
   it("leaves the cover of other titles alone", () => {
-    expect(cardArt({ type: "COMIC", coverKey: null, photos: [] })).toEqual({
+    expect(
+      titlePictures({ type: "COMIC", coverKey: null, photos: [] }),
+    ).toEqual({ coverKey: null, previewKeys: [] });
+  });
+});
+
+describe("cardArt", () => {
+  const album = {
+    type: "ALBUM",
+    slug: "harbor",
     coverKey: null,
-      previewKeys: [],
+    coverColors: ["#d8102a", "#2f7f7a", "#3a6ea5"],
+    coverColorsKey: "a",
+  } as const;
+
+  it("has the light of the photo that is the cover", () => {
+    const photos = [{ thumbKey: "a" }, { thumbKey: "b" }];
+    expect(cardArt({ ...album, photos })).toEqual({
+      coverKey: "a",
+      previewKeys: ["b"],
+      light: album.coverColors.map(toLight),
+    });
   });
+
+  it("has no light once another photo comes first", () => {
+    const photos = [{ thumbKey: "b" }, { thumbKey: "a" }];
+    expect(cardArt({ ...album, photos }).light).toBeNull();
   });
 });
diff --git a/src/lib/card-title.test.ts b/src/lib/card-title.test.ts
--- a/src/lib/card-title.test.ts
+++ b/src/lib/card-title.test.ts
@@ -9,6 +9,7 @@ describe("toCardTitle", () => {
       type: "COMIC",
       coverKey: null,
       previewKeys: [],
+      light: ["#501141", "#89433d", "#451a42"],
       ageRating: "ALL",
       genres: ["Fantasy"],
       latestNumber: null,
@@ -22,6 +23,7 @@ describe("toCardTitle", () => {
       type: "COMIC",
       coverKey: null,
       previewKeys: [],
+      light: ["#501141", "#89433d", "#451a42"],
       genres: ["Fantasy"],
       latestNumber: null,
       durationSec: null,
diff --git a/src/server/db/constraints.db.test.ts b/src/server/db/constraints.db.test.ts
--- a/src/server/db/constraints.db.test.ts
+++ b/src/server/db/constraints.db.test.ts
@@ -163,3 +163,30 @@ describe("album photos", () => {
     await expect(makePhoto({ status, ...files })).rejects.toThrow();
   });
 });
+
+describe("the colours of a cover", () => {
+  const three = ["#501141", "#89433d", "#451a42"];
+  const make = (data: object) =>
+    db.title.create({ data: { ...baseTitle, ...data } });
+
+  it("may be missing", async () => {
+    await expect(make({})).resolves.toMatchObject({
+      coverColors: [],
+      coverColorsKey: null,
+    });
+  });
+
+  it("accepts three with the picture they are from", async () => {
+    await expect(
+      make({ coverColors: three, coverColorsKey: "covers/a/1.webp" }),
+    ).resolves.toMatchObject({ coverColors: three });
+  });
+
+  it.each([
+    ["colours without a picture", { coverColors: three }],
+    ["a picture without colours", { coverColorsKey: "k" }],
+    ["two colours", { coverColors: three.slice(1), coverColorsKey: "k" }],
+  ])("rejects %s", async (_name, data) => {
+    await expect(make(data)).rejects.toThrow();
+  });
+});
```

- [x] **Step 2: Run them to make sure they fail**

Run: `pnpm exec vitest run --project unit src/lib/album-art.test.ts src/lib/card-title.test.ts` and `pnpm exec vitest run --project db src/server/db/constraints.db.test.ts`
Expected: the new tests fail: `titlePictures` does not exist, and the database does not know `coverColors`.

- [x] **Step 3: Add the columns**

```diff
diff --git a/prisma/schema.prisma b/prisma/schema.prisma
--- a/prisma/schema.prisma
+++ b/prisma/schema.prisma
@@ -82,6 +82,11 @@ model Title {
   /// Object key in the public bucket, never a URL. An album has the thumbKey
   /// of the chosen photo here, or null for its first photo.
   coverKey       String?
+  /// Three colours such as "#89433d", read from the picture `coverColorsKey`.
+  /// They count only while the title shows that picture (`coverLight`).
+  /// Written only by src/server/jobs/cover-colors.ts.
+  coverColors    String[]      @default([])
+  coverColorsKey String?
   ageRating      AgeRating?
   rightsNote     String?
   /// Videos only; a comic never has one (database CHECK).
```

`prisma/migrations/20261229120000_cover_colours/migration.sql`

```sql
-- Colours read from each cover, for the light behind a page. Only adds columns.

-- AlterTable
ALTER TABLE "Title" ADD COLUMN     "coverColors" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "coverColorsKey" TEXT;

-- Three colours and the picture they are from, or neither.
ALTER TABLE "Title" ADD CONSTRAINT "Title_cover_colors_complete"
  CHECK (
    COALESCE(cardinality("coverColors"), 0)
      = CASE WHEN "coverColorsKey" IS NULL THEN 0 ELSE 3 END
  );
```

Run: `pnpm exec prisma format && pnpm exec prisma generate`

- [x] **Step 4: Hand the light to pages and cards**

```diff
diff --git a/src/components/recent-row.tsx b/src/components/recent-row.tsx
--- a/src/components/recent-row.tsx
+++ b/src/components/recent-row.tsx
@@ -50,6 +50,7 @@ function savedCard(slug: string, entry: ProgressEntry): CardTitle {
     type: entry.type,
     coverKey: null,
     previewKeys: [],
+    light: null,
     genres: [],
     latestNumber: null,
     durationSec: null,
diff --git a/src/lib/album-art.ts b/src/lib/album-art.ts
--- a/src/lib/album-art.ts
+++ b/src/lib/album-art.ts
@@ -1,3 +1,4 @@
+import { coverLight, type CoverLight } from "./cover-light";
 import type { TitleTypeValue } from "./title-type";
 
 /** Photos an album's card shows beside its cover. */
@@ -23,12 +24,15 @@ export function albumArt(
   };
 }
 
-/** The pictures on any title's card; only an album has more than its cover. */
-export function cardArt(title: {
+/** What decides which picture a title shows. */
+export type CoverSource = {
   type: TitleTypeValue;
   coverKey: string | null;
   photos: readonly { thumbKey: string | null }[];
-}): ReturnType<typeof albumArt> {
+};
+
+/** The pictures of any title; only an album has more than its cover. */
+export function titlePictures(title: CoverSource): ReturnType<typeof albumArt> {
   return title.type === "ALBUM"
     ? albumArt(
         title.coverKey,
@@ -36,3 +40,18 @@ export function cardArt(title: {
       )
     : { coverKey: title.coverKey, previewKeys: [] };
 }
+
+/** What any title's card shows: its pictures and the light of its cover. */
+export function cardArt(
+  title: CoverSource & {
+    slug: string;
+    coverColors: readonly string[];
+    coverColorsKey: string | null;
+  },
+): ReturnType<typeof albumArt> & { light: CoverLight | null } {
+  const pictures = titlePictures(title);
+  return {
+    ...pictures,
+    light: coverLight({ ...title, coverKey: pictures.coverKey }),
+  };
+}
diff --git a/src/lib/card-title.ts b/src/lib/card-title.ts
--- a/src/lib/card-title.ts
+++ b/src/lib/card-title.ts
@@ -1,4 +1,5 @@
 import type { TitleSummary } from "./catalog-schemas";
+import type { CoverLight } from "./cover-light";
 import { formatDuration } from "./format-duration";
 import type { Freshness } from "./freshness";
 import type { TitleTypeValue } from "./title-type";
@@ -11,6 +12,8 @@ export type CardTitle = {
   coverKey: string | null;
   /** Photos beside an album's cover. */
   previewKeys: string[];
+  /** Colours for the light behind it; null while they are not known. */
+  light: CoverLight | null;
   genres: string[];
   /** Latest published chapter of a comic. */
   latestNumber: number | null;
@@ -40,6 +43,7 @@ export function toCardTitle(t: TitleSummary): CardTitle {
     type: t.type,
     coverKey: t.coverKey,
     previewKeys: t.previewKeys,
+    light: t.light,
     genres: t.genres,
     latestNumber: t.latestNumber,
     durationSec: t.durationSec,
diff --git a/src/lib/catalog-schemas.ts b/src/lib/catalog-schemas.ts
--- a/src/lib/catalog-schemas.ts
+++ b/src/lib/catalog-schemas.ts
@@ -1,5 +1,6 @@
 import type { Freshness } from "./freshness";
 import { TITLE_TYPES, type TitleTypeValue } from "./title-type";
+import type { CoverLight } from "./cover-light";
 import { z } from "./zod";
 
 export const PAGE_SIZE = { default: 24, max: 50 } as const;
@@ -61,6 +62,8 @@ export type TitleSummary = {
   coverKey: string | null;
   /** Up to two photos shown beside an album's cover; empty for other types. */
   previewKeys: string[];
+  /** Colours for the light behind it; null while they are not known. */
+  light: CoverLight | null;
   ageRating: AgeRatingValue | null;
   genres: string[];
   /** Latest published chapter of a comic; null for other types. */
diff --git a/src/server/admin/titles.ts b/src/server/admin/titles.ts
--- a/src/server/admin/titles.ts
+++ b/src/server/admin/titles.ts
@@ -76,6 +76,8 @@ export function listAdminTitles(db: PrismaClient) {
       name: true,
       type: true,
       coverKey: true,
+      coverColors: true,
+      coverColorsKey: true,
       status: true,
       ownerOnly: true,
       video: { select: { status: true, durationSec: true } },
```

The photos of the sample albums are drawn on request and are no files, so the job could never read them. The seed gives these albums the colours of their first drawing:

```diff
diff --git a/prisma/seed-core.ts b/prisma/seed-core.ts
--- a/prisma/seed-core.ts
+++ b/prisma/seed-core.ts
@@ -1,4 +1,5 @@
 import type { PrismaClient } from "../src/generated/prisma/client";
+import { pickPalette } from "../src/lib/cover-palette";
 import {
   SEED_CATEGORIES,
   SEED_GENRES,
@@ -152,6 +153,16 @@ export async function seed(db: PrismaClient): Promise<SeedSummary> {
           ...size,
         })),
       });
+      // These drawings are no files the server could read colours from.
+      const first = `seed/${t.slug}/photos/1`;
+      const { from, to } = pickPalette(first);
+      await db.title.update({
+        where: { id: title.id },
+        data: {
+          coverColors: [from, from, to],
+          coverColorsKey: `${first}/thumb.webp`,
+        },
+      });
       summary.photos += t.photos.length;
     }
   }
```

- [x] **Step 5: Run the tests again**

Run: the two commands of step 2, then `pnpm lint && pnpm typecheck`
Expected: all pass. The database tests apply the migration `20261229120000_cover_colours`.

- [x] **Step 6: Check that the schema and the migrations agree**

Run: `pnpm exec prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code`
Expected: `No difference detected.`

- [x] **Step 7: Commit**

```bash
git add prisma src
git commit -m "feat(covers): store the colours of a cover with the picture they are from"
```

---

### Task 3: The job that reads them

**Files:**
- Create: `src/server/jobs/cover-colors.ts`
- Modify: `src/server/jobs/enqueue.ts`, `src/instrumentation.ts`, `src/app/admin/albums/actions.ts`, `src/app/admin/titles/actions.ts`
- Test: `src/server/jobs/cover-colors.db.test.ts`

**Interfaces:**
- Consumes: `readCoverColors` (task 1), `titlePictures` and the two columns (task 2), `imageBucket`, `readyPhotos`, `startRepeating`, the image queue in `enqueue.ts`.
- Produces: `addCoverColors(titleId, { db, storage }, failures?)` for one title, `addMissingCoverColors({ db, storage }, failures?)` for all, and `enqueueCoverColors(titleId)` for server actions.

A broken picture counts as a failed try. Storage that cannot be reached does not: it ends the turn, `startRepeating` logs it, and the next turn goes on. Otherwise three minutes without storage would leave every cover without colours until a restart.

- [x] **Step 1: Write the failing tests** in `src/server/jobs/cover-colors.db.test.ts`

```ts
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NO_EDIT } from "@/lib/photo-edit";
import { editPhoto } from "@/server/admin/photo-edits";
import {
  deletePhoto,
  reorderPhotos,
  setCoverPhoto,
} from "@/server/admin/photos";
import { releaseTitle } from "@/server/admin/release";
import { getTitleBySlug, listTitles } from "@/server/catalog/queries";
import { db } from "@/server/db/client";
import { log } from "@/server/log";
import { imageBucket } from "@/server/storage/image-bucket";
import { photoKeys } from "@/server/storage/keys";
import { createLocalDriver } from "@/server/storage/local-driver";
import { StorageError, type StorageService } from "@/server/storage/types";
import { cleanDatabase } from "../../../test/clean-database";
import { addCoverColors, addMissingCoverColors } from "./cover-colors";
import { waitForDeletions } from "./deletions";

const RED = "#ff0000";
const GREEN = "#00ff00";
const BLUE = "#0000ff";
const SLUG = "colours";

let root: string;
let storage: StorageService;
let failures: Map<string, number>;
let logged: ReturnType<typeof vi.spyOn>;

beforeEach(async () => {
  await cleanDatabase(db);
  root = await mkdtemp(join(tmpdir(), "os-colors-"));
  storage = createLocalDriver({
    rootDir: root,
    baseUrl: "http://localhost:3000",
    secret: "s".repeat(32),
  });
  failures = new Map();
  logged = vi.spyOn(log, "error").mockImplementation(() => {});
  vi.spyOn(log, "info").mockImplementation(() => {});
});
afterEach(async () => {
  await waitForDeletions();
  vi.restoreAllMocks();
  await rm(root, { recursive: true, force: true });
});

const run = () => addMissingCoverColors({ db, storage }, failures);

/** A one-coloured picture, without loss so that the colour stays exact. */
const picture = (background: string) =>
  sharp({ create: { width: 60, height: 90, channels: 3, background } })
    .webp({ lossless: true })
    .toBuffer();

async function store(key: string, colour: string, ownerOnly = false) {
  const data = await picture(colour);
  await storage.put(imageBucket({ ownerOnly }), key, data, "image/webp");
  return key;
}

async function makeComic(coverKey: string | null, data: object = {}) {
  const base = { type: "COMIC", name: "Colours", slug: SLUG } as const;
  return (await db.title.create({ data: { ...base, coverKey, ...data } })).id;
}

/** A published album; every photo has one colour. */
async function makeAlbum(colours: string[]) {
  const album = await db.title.create({
    data: {
      type: "ALBUM",
      name: "Colours",
      slug: SLUG,
      status: "PUBLISHED",
      publishedAt: new Date(),
      ageRating: "ALL",
      rightsNote: "Original work",
    },
  });
  const ids: string[] = [];
  for (const [index, colour] of colours.entries()) {
    const id = `photo${index}`;
    const keys = photoKeys(album.id, id, "run");
    await store(keys.imageKey, colour);
    await store(keys.thumbKey, colour);
    await db.photo.create({
      data: {
        id,
        titleId: album.id,
        position: index + 1,
        status: "READY",
        width: 60,
        height: 90,
        ...keys,
      },
    });
    ids.push(id);
  }
  return { id: album.id, ids };
}

const saved = (id: string) =>
  db.title.findUniqueOrThrow({
    where: { id },
    select: { coverColors: true, coverColorsKey: true },
  });
const firstColour = async (id: string) => (await saved(id)).coverColors[0];
/** What a reader gets. */
const light = async () => (await getTitleBySlug(SLUG))!.light;

describe("one cover", () => {
  it("gets its colours and remembers the picture", async () => {
    const id = await makeComic(await store("covers/a/1.webp", RED));
    await run();
    expect(await saved(id)).toEqual({
      coverColors: [RED, RED, RED],
      coverColorsKey: "covers/a/1.webp",
    });
  });

  it("is read once", async () => {
    await makeComic(await store("covers/a/1.webp", RED));
    const get = vi.spyOn(storage, "get");
    await run();
    await run();
    expect(get).toHaveBeenCalledTimes(1);
  });

  it("is read again after another cover was saved", async () => {
    const id = await makeComic(await store("covers/a/1.webp", RED));
    await run();
    const coverKey = await store("covers/a/2.webp", BLUE);
    await db.title.update({ where: { id }, data: { coverKey } });
    await addCoverColors(id, { db, storage }, failures);
    expect(await firstColour(id)).toBe(BLUE);
  });

  it("changes only the title that was asked for", async () => {
    const id = await makeComic(await store("covers/a/1.webp", RED));
    const other = await makeComic(await store("covers/b/1.webp", RED), {
      slug: "other",
    });
    await addCoverColors(id, { db, storage }, failures);
    expect(await firstColour(id)).toBe(RED);
    expect(await firstColour(other)).toBeUndefined();
  });

  it("does nothing without a cover or for a deleted title", async () => {
    const id = await makeComic(null);
    const get = vi.spyOn(storage, "get");
    await run();
    await addCoverColors("gone", { db, storage }, failures);
    expect(await saved(id)).toEqual({ coverColors: [], coverColorsKey: null });
    expect(get).not.toHaveBeenCalled();
  });
});

describe("an album", () => {
  it("follows its first photo, its chosen photo and a delete", async () => {
    const { id, ids } = await makeAlbum([RED, GREEN, BLUE]);
    await run();
    expect(await firstColour(id)).toBe(RED);

    await setCoverPhoto({ id: ids[2]! }, db);
    expect(await light()).toBeNull();
    await run();
    expect(await firstColour(id)).toBe(BLUE);

    await deletePhoto({ id: ids[2]! }, db, storage);
    await run();
    expect(await firstColour(id)).toBe(RED);
  });

  it("follows a new order", async () => {
    const { id, ids } = await makeAlbum([RED, GREEN]);
    await run();
    await reorderPhotos({ titleId: id, ids: [ids[1]!, ids[0]!] }, db);
    expect(await light()).toBeNull();
    await run();
    expect(await firstColour(id)).toBe(GREEN);
  });

  it("follows an edit of its cover", async () => {
    const { id, ids } = await makeAlbum([RED]);
    await run();
    const { coverColorsKey } = await saved(id);
    await editPhoto(
      { id: ids[0]!, edit: { ...NO_EDIT, turns: 1 } },
      db,
      storage,
    );
    expect(await light()).toBeNull();
    await run();
    expect((await saved(id)).coverColorsKey).not.toBe(coverColorsKey);
    expect(await light()).not.toBeNull();
  });
});

describe("an owner-only title", () => {
  it("gets colours from the private bucket, and no reader sees them", async () => {
    const key = await store("covers/a/1.webp", RED, true);
    const id = await makeComic(key, { ownerOnly: true });
    await run();
    expect(await firstColour(id)).toBe(RED);
    expect(await getTitleBySlug(SLUG)).toBeNull();
    expect((await listTitles({})).items).toEqual([]);
  });

  it("gets them again when it is made public", async () => {
    const key = await store("covers/a/1.webp", RED, true);
    const id = await makeComic(key, { ownerOnly: true });
    await run();
    expect(await releaseTitle(id, db, storage)).toMatchObject({ ok: true });
    await run();
    const { coverKey, coverColorsKey } = await db.title.findUniqueOrThrow({
      where: { id },
    });
    expect(coverKey).not.toBe(key);
    expect(coverColorsKey).toBe(coverKey);
  });
});

describe("when something is wrong", () => {
  it("tries a broken picture three times, then a new cover at once", async () => {
    const broken = "covers/a/broken.webp";
    await storage.put("public", broken, Buffer.from("text"), "image/webp");
    const id = await makeComic(broken);
    const get = vi.spyOn(storage, "get");
    for (let i = 0; i < 5; i++) await run();
    expect(get).toHaveBeenCalledTimes(3);
    expect(logged).toHaveBeenCalledWith("cover.colors_failed", {
      titleId: id,
      error: expect.any(Error),
    });

    const coverKey = await store("covers/a/2.webp", RED);
    await db.title.update({ where: { id }, data: { coverKey } });
    await run();
    expect(await firstColour(id)).toBe(RED);
  });

  it("goes on with the next title after a missing file", async () => {
    await makeComic("covers/a/missing.webp");
    const id = await makeComic(await store("covers/b/1.webp", RED), {
      slug: "other",
    });
    await run();
    expect(await firstColour(id)).toBe(RED);
  });

  it("does not give up on a cover while storage is down", async () => {
    const id = await makeComic(await store("covers/a/1.webp", RED));
    const get = vi
      .spyOn(storage, "get")
      .mockRejectedValue(new StorageError("request_failed"));
    for (let i = 0; i < 5; i++) await expect(run()).rejects.toThrow();
    get.mockRestore();
    await run();
    expect(await firstColour(id)).toBe(RED);
  });
});

it("never sends the key of the picture to a page", async () => {
  await makeAlbum([RED]);
  await run();
  const [item] = (await listTitles({})).items;
  expect(item!.light).toHaveLength(3);
  expect(item).not.toHaveProperty("coverColors");
  expect(item).not.toHaveProperty("coverColorsKey");
});
```

- [x] **Step 2: Run them to make sure they fail**

Run: `pnpm exec vitest run --project db src/server/jobs/cover-colors.db.test.ts`
Expected: FAIL, `./cover-colors` cannot be found.

- [x] **Step 3: Write the job** in `src/server/jobs/cover-colors.ts`

```ts
import "server-only";
import type { PrismaClient } from "@/generated/prisma/client";
import { ALBUM_ART_PHOTOS, titlePictures } from "@/lib/album-art";
import { MAX_UPLOAD_BYTES } from "@/lib/image-limits";
import { readyPhotos } from "@/server/catalog/visibility";
import { ImageError } from "@/server/images/convert";
import { readCoverColors } from "@/server/images/read-colors";
import { log } from "@/server/log";
import { imageBucket } from "@/server/storage/image-bucket";
import { StorageError, type StorageService } from "@/server/storage/types";

/** Tries per picture, so a broken one is not read forever. */
const MAX_ATTEMPTS = 3;

export interface ColorDeps {
  db: PrismaClient;
  storage: StorageService;
}

/** What decides which picture a title shows, and whose colours it has. */
const coverSelect = {
  id: true,
  type: true,
  coverKey: true,
  coverColorsKey: true,
  ownerOnly: true,
  photos: {
    ...readyPhotos,
    select: { thumbKey: true },
    take: ALBUM_ART_PHOTOS,
  },
} as const;

const findTitles = (db: PrismaClient, id?: string) =>
  db.title.findMany({ where: { id }, select: coverSelect });
type CoverRow = Awaited<ReturnType<typeof findTitles>>[number];

/** The picture whose colours are missing, or `null` when nothing is to do. */
function missingFor(title: CoverRow): string | null {
  const { coverKey } = titlePictures(title);
  return coverKey === title.coverColorsKey ? null : coverKey;
}

/** Failed tries by picture. Kept in memory: a restart tries again. */
const sharedFailures = new Map<string, number>();

/** @returns Whether colours were saved. */
async function readFor(
  title: CoverRow,
  { db, storage }: ColorDeps,
  failures: Map<string, number>,
): Promise<boolean> {
  const key = missingFor(title);
  if (!key || (failures.get(key) ?? 0) >= MAX_ATTEMPTS) return false;
  try {
    const picture = await storage.get(
      imageBucket(title),
      key,
      MAX_UPLOAD_BYTES,
    );
    const coverColors = await readCoverColors(picture);
    // No check of what changed meanwhile: with another cover, these colours
    // do not count, and the next turn reads the new one.
    const saved = await db.title.updateMany({
      where: { id: title.id },
      data: { coverColors, coverColorsKey: key },
    });
    failures.delete(key);
    return saved.count > 0;
  } catch (error) {
    const broken =
      error instanceof ImageError ||
      (error instanceof StorageError && error.code !== "request_failed");
    // Storage or the database is down: not the picture's fault.
    if (!broken) throw error;
    failures.set(key, (failures.get(key) ?? 0) + 1);
    log.error("cover.colors_failed", { titleId: title.id, error });
    return false;
  }
}

/**
 * Reads the colours of one title's cover if they are missing or old. Only this
 * file writes `coverColors` and `coverColorsKey`.
 *
 * @throws When storage or the database cannot be reached.
 */
export async function addCoverColors(
  titleId: string,
  deps: ColorDeps,
  failures: Map<string, number> = sharedFailures,
): Promise<void> {
  const [title] = await findTitles(deps.db, titleId);
  if (title) await readFor(title, deps, failures);
}

/**
 * The same for every title, one at a time. Finds every kind of change by
 * comparing keys, also covers from before this existed. Loads all titles, which
 * suits a site of this size.
 *
 * @throws When storage or the database cannot be reached; the next turn goes on.
 */
export async function addMissingCoverColors(
  deps: ColorDeps,
  failures: Map<string, number> = sharedFailures,
): Promise<void> {
  let count = 0;
  try {
    for (const title of await findTitles(deps.db)) {
      if (await readFor(title, deps, failures)) count++;
    }
  } finally {
    if (count > 0) log.info("cover.colors_read", { count });
  }
}
```

- [x] **Step 4: Run the tests again**

Run: the command of step 2
Expected: 14 tests pass.

- [x] **Step 5: Start it once a minute, and after admin actions that can change a cover**

```diff
diff --git a/src/app/admin/albums/actions.ts b/src/app/admin/albums/actions.ts
--- a/src/app/admin/albums/actions.ts
+++ b/src/app/admin/albums/actions.ts
@@ -22,11 +22,15 @@ import {
   setCoverPhoto,
 } from "@/server/admin/photos";
 import { db } from "@/server/db/client";
-import { enqueuePhoto } from "@/server/jobs/enqueue";
+import { enqueueCoverColors, enqueuePhoto } from "@/server/jobs/enqueue";
 import { getStorage } from "@/server/storage";
 
-/** The album's page shows every photo; the library its cover and count. */
+/**
+ * The album's page shows every photo; the library its cover and count. Any of
+ * these changes may also give the album another cover.
+ */
 function refreshAlbum(titleId: string): void {
+  enqueueCoverColors(titleId);
   revalidatePath(routes.admin.title(titleId));
   revalidatePath(routes.admin.home);
 }
diff --git a/src/app/admin/titles/actions.ts b/src/app/admin/titles/actions.ts
--- a/src/app/admin/titles/actions.ts
+++ b/src/app/admin/titles/actions.ts
@@ -22,6 +22,7 @@ import {
 } from "@/server/admin/titles";
 import { prepareVideoUpload } from "@/server/admin/videos";
 import { db } from "@/server/db/client";
+import { enqueueCoverColors } from "@/server/jobs/enqueue";
 import { syncVideo } from "@/server/jobs/video-sync";
 import { getVideoService, VideoError } from "@/server/video";
 import { getStorage } from "@/server/storage";
@@ -120,6 +121,7 @@ export const processCoverAction = adminAction(
       fromVideo,
     });
     if (result.ok) {
+      enqueueCoverColors(titleId);
       revalidatePath(routes.admin.title(titleId));
       revalidatePath(routes.admin.home);
     }
diff --git a/src/instrumentation.ts b/src/instrumentation.ts
--- a/src/instrumentation.ts
+++ b/src/instrumentation.ts
@@ -1,5 +1,7 @@
 /** How often files that are still to be deleted are looked for. */
 const DELETION_RETRY_SECONDS = 60;
+/** How often covers whose colours are missing or old are looked for. */
+const COVER_COLORS_SECONDS = 60;
 
 /**
  * Runs once when the Next.js server starts.
@@ -10,6 +12,7 @@ const DELETION_RETRY_SECONDS = 60;
  * - Videos still waiting for the provider are checked on a timer, in case a
  *   webhook is missed. The same check makes missing video covers.
  * - Files that could not be deleted are tried again on a second timer.
+ * - Covers without colours get them on a third timer.
  */
 export async function register(): Promise<void> {
   if (process.env.NEXT_RUNTIME === "nodejs") {
@@ -30,6 +33,7 @@ export async function register(): Promise<void> {
       { getStorage },
       sync,
       deletions,
+      colors,
       { startRepeating },
     ] = await Promise.all([
       import("@/server/env"),
@@ -37,6 +41,7 @@ export async function register(): Promise<void> {
       import("@/server/storage"),
       import("@/server/jobs/video-sync"),
       import("@/server/jobs/deletions"),
+      import("@/server/jobs/cover-colors"),
       import("@/server/jobs/repeat"),
     ]);
     const services = () => ({
@@ -54,5 +59,10 @@ export async function register(): Promise<void> {
       () => deletions.retryDeletions(services()),
       DELETION_RETRY_SECONDS,
     );
+    startRepeating(
+      "cover.colors",
+      () => colors.addMissingCoverColors(services()),
+      COVER_COLORS_SECONDS,
+    );
   }
 }
diff --git a/src/server/jobs/enqueue.ts b/src/server/jobs/enqueue.ts
--- a/src/server/jobs/enqueue.ts
+++ b/src/server/jobs/enqueue.ts
@@ -2,6 +2,7 @@ import "server-only";
 import { db } from "@/server/db/client";
 import { getStorage } from "@/server/storage";
 import { processChapter } from "./chapter-processor";
+import { addCoverColors } from "./cover-colors";
 import { createJobQueue } from "./job-queue";
 import { processPhoto } from "./photo-processor";
 
@@ -21,3 +22,10 @@ export function enqueuePhoto(photoId: string): void {
     processPhoto(photoId, { db, storage: getStorage() }),
   );
 }
+
+/** Reads the colours of a title's cover after a change that may concern it. */
+export function enqueueCoverColors(titleId: string): void {
+  queue.enqueue(`colors:${titleId}`, () =>
+    addCoverColors(titleId, { db, storage: getStorage() }),
+  );
+}
```

- [x] **Step 6: Run all database tests**, in two halves at the same time

```bash
(pnpm exec vitest run --project db --shard=1/2) & (TEST_DATABASE_URL="$E2E_DB" pnpm exec vitest run --project db --shard=2/2) & wait
pnpm lint && pnpm typecheck
```

Expected: 403 tests pass in both halves together, no lint or type error.

- [x] **Step 7: Commit**

```bash
git add src
git commit -m "feat(covers): a job keeps the colours of every cover up to date"
```

---

### Task 4: Draw the light

**Files:**
- Create: `src/components/light-style.ts`, `e2e/cover-light.spec.ts`
- Modify: `src/app/globals.css`, `src/components/title-backdrop.tsx`, `src/components/title-cover.tsx`, `src/components/frame-art.tsx`, `e2e/admin-cover.spec.ts`

**Interfaces:**
- Consumes: `light` on every title (task 2), `enqueueCoverColors` (task 3).
- Produces: the class `cover-light`, which reads `--light-1`, `--light-2` and `--light-3`, and `lightStyle(light: CoverLight | null | undefined): CSSProperties | undefined` from `@/components/light-style`.
- `TitleBackdrop` now needs only `title.light`. Its callers pass a whole title and stay as they are.

The light behind a loading picture is the background of the `img` in `TitleCover` itself. So every card, the banner and the photos beside an album's cover get it from one place.

- [x] **Step 1: Write the failing tests**

`e2e/cover-light.spec.ts`

```ts
import { expect, test } from "@playwright/test";

const WITH_LIGHT = [
  "/",
  "/titles/lantern-street",
  "/titles/behind-the-pages",
  "/titles/harbor-at-first-light",
];

test("the light of a cover is a gradient, and nothing is blurred", async ({
  page,
}) => {
  for (const path of [...WITH_LIGHT, "/browse"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    const seen = await page.evaluate(() => {
      const styles = [...document.querySelectorAll("main *")].map((element) =>
        getComputedStyle(element),
      );
      return {
        blurred: styles.filter(({ filter }) => filter.includes("blur")).length,
        lit: [...document.querySelectorAll("main .cover-light")].filter(
          (element) =>
            getComputedStyle(element).backgroundImage.includes("gradient"),
        ).length,
      };
    });
    expect(seen.blurred, path).toBe(0);
    if (WITH_LIGHT.includes(path)) {
      expect(seen.lit, path).toBeGreaterThan(0);
    }
  }
});
```

```diff
diff --git a/e2e/admin-cover.spec.ts b/e2e/admin-cover.spec.ts
--- a/e2e/admin-cover.spec.ts
+++ b/e2e/admin-cover.spec.ts
@@ -190,6 +190,45 @@ test("the frame at the chosen second is on screen and becomes the cover", async
   expect(await edges(page)).toEqual(["green", "green"]);
 });
 
+test("a card has the colours of its cover while the picture loads", async ({
+  page,
+}, info) => {
+  const name = info.retry ? `E2E Light ${info.retry}` : "E2E Light";
+  await page.goto("/admin/titles/new");
+  await page.getByLabel(messages.admin.fields.name, { exact: true }).fill(name);
+  await page.getByRole("button", { name: messages.admin.save }).click();
+  await expect(page.getByRole("heading", { level: 1 })).toHaveText(name);
+  await page.getByTestId("cover-input").setInputFiles({
+    name: "red.png",
+    mimeType: "image/png",
+    buffer: await sharp({
+      create: { width: 600, height: 900, channels: 3, background: "#f00" },
+    })
+      .png()
+      .toBuffer(),
+  });
+  await page.getByRole("button", { name: cover.save }).click();
+  await expect(page.getByText(cover.done)).toBeVisible();
+
+  // The pictures never arrive.
+  await page.route("**/covers/**", () => {});
+  const art = page
+    .getByRole("link", { name: new RegExp(name) })
+    .locator("img.cover-light");
+  // The colours are read right after the answer to "save".
+  await expect(async () => {
+    await page.goto("/admin", { waitUntil: "domcontentloaded" });
+    await expect(art).toHaveAttribute("style", /--light-1/, { timeout: 1000 });
+  }).toPass({ timeout: 10_000 });
+  const { data } = await sharp(await art.screenshot())
+    .resize(1, 1)
+    .removeAlpha()
+    .raw()
+    .toBuffer({ resolveWithObject: true });
+  expect(nameOf(data)).toBe("red");
+  expect(data[0]! - data[2]!).toBeGreaterThan(40);
+});
+
 test("a READER gets 403 for the pictures and the file", async ({ browser }) => {
   const reader = await browser.newContext({ storageState: READER_STATE });
   for (const file of ["stills", "video-file"]) {
```

- [x] **Step 2: Run the first one to make sure it fails**

```bash
TEST_DATABASE_URL="$E2E_DB" pnpm exec tsx e2e/prepare-database.ts
TEST_DATABASE_URL="$E2E_DB" pnpm exec playwright test cover-light --project=w360
```

Expected: FAIL on `/`, because blurred elements are found.

- [x] **Step 3: Draw it**

```diff
diff --git a/src/app/globals.css b/src/app/globals.css
--- a/src/app/globals.css
+++ b/src/app/globals.css
@@ -147,6 +147,17 @@
     display: none;
   }
 
+  /*
+   * The light of a cover, from colours that `coverLight` made dark enough for
+   * text. Without colours the variables are not set and nothing is drawn.
+   */
+  .cover-light {
+    background-image:
+      radial-gradient(90% 90% at 12% 8%, var(--light-1), transparent),
+      radial-gradient(90% 100% at 92% 30%, var(--light-2), transparent),
+      linear-gradient(var(--light-3), var(--light-3));
+  }
+
   /* One slide of the banner is the clock for everything inside it. */
   .hero-slide {
     view-timeline: --slide inline;
```

`src/components/light-style.ts`

```ts
import type { CSSProperties } from "react";
import type { CoverLight } from "@/lib/cover-light";

/** Hands a title's light to the class `cover-light`. */
export function lightStyle(
  light: CoverLight | null | undefined,
): CSSProperties | undefined {
  if (!light) return undefined;
  const [left, right, ground] = light;
  return {
    "--light-1": left,
    "--light-2": right,
    "--light-3": ground,
  } as CSSProperties; // React's type has no custom properties.
}
```

```diff
diff --git a/src/components/frame-art.tsx b/src/components/frame-art.tsx
--- a/src/components/frame-art.tsx
+++ b/src/components/frame-art.tsx
@@ -1,3 +1,4 @@
+import { lightStyle } from "@/components/light-style";
 import { TitleCover } from "@/components/title-cover";
 import type { CardTitle } from "@/lib/card-title";
 import { cn } from "@/lib/utils";
@@ -7,7 +8,7 @@ const COLLAGE_CLASS = ["grid-cols-1", "grid-cols-2", "grid-cols-3 grid-rows-2"];
 
 /**
  * Any cover in a 16:9 frame: a video's thumbnail fills it, a comic's poster
- * stands uncropped in front of its own blurred colours, and an album shows its
+ * stands uncropped in front of its own colours, and an album shows its
  * cover with two more photos. This is what lets all types share a row. The
  * parent gives the box: `relative`, 16:9 and `overflow-hidden`.
  */
@@ -18,7 +19,7 @@ export function FrameArt({
 }: {
   title: Pick<
     CardTitle,
-    "slug" | "name" | "type" | "coverKey" | "previewKeys"
+    "slug" | "name" | "type" | "coverKey" | "previewKeys" | "light"
   > & {
     ownerOnly?: boolean;
   };
@@ -61,13 +62,10 @@ export function FrameArt({
     );
   }
   return (
-    <div className={cn("relative size-full", className)}>
-      <TitleCover
-        title={title}
-        ratio="2:3"
-        decorative
-        className="scale-125 opacity-60 blur-lg"
-      />
+    <div
+      className={cn("cover-light relative size-full", className)}
+      style={lightStyle(title.light)}
+    >
       <div
         className={cn(
           "absolute inset-y-[6%] aspect-[2/3] overflow-hidden rounded-sm shadow-lg ring-1 shadow-black/60 ring-white/15",
diff --git a/src/components/title-backdrop.tsx b/src/components/title-backdrop.tsx
--- a/src/components/title-backdrop.tsx
+++ b/src/components/title-backdrop.tsx
@@ -1,21 +1,20 @@
-import { TitleCover } from "@/components/title-cover";
+import { lightStyle } from "@/components/light-style";
+import type { CoverLight } from "@/lib/cover-light";
 
-/** A cover blurred behind a page header, like light from a screen. Decorative. */
+/** The colours of a cover behind a page header, like light from a screen. */
 export function TitleBackdrop({
   title,
 }: {
-  title: { slug: string; name: string; coverKey: string | null };
+  title: { light: CoverLight | null };
 }) {
   return (
     <div
       aria-hidden="true"
       className="absolute inset-x-0 -top-14 bottom-0 -z-10 overflow-hidden"
     >
-      <TitleCover
-        title={title}
-        ratio="2:3"
-        decorative
-        className="scale-125 opacity-90 blur-3xl brightness-60 saturate-150"
+      <div
+        className="cover-light absolute inset-0"
+        style={lightStyle(title.light)}
       />
       <div className="absolute inset-0 bg-gradient-to-t from-background via-background/55 to-background/10" />
       {/* Keeps the clear top bar readable. */}
diff --git a/src/components/title-cover.tsx b/src/components/title-cover.tsx
--- a/src/components/title-cover.tsx
+++ b/src/components/title-cover.tsx
@@ -1,4 +1,6 @@
 import { PlaceholderCover } from "@/components/placeholder-cover";
+import { lightStyle } from "@/components/light-style";
+import type { CoverLight } from "@/lib/cover-light";
 import { titleImageUrl } from "@/lib/image-url";
 import { cn } from "@/lib/utils";
 
@@ -7,6 +9,8 @@ type TitleCoverProps = {
     slug: string;
     name: string;
     coverKey: string | null;
+    /** Fills the box until the picture is there. */
+    light?: CoverLight | null;
     /** Only the admin pages have such titles; their images are private. */
     ownerOnly?: boolean;
   };
@@ -50,7 +54,8 @@ export function TitleCover({
       loading={priority ? "eager" : "lazy"}
       fetchPriority={priority ? "high" : undefined}
       decoding="async"
-      className={cn("size-full object-cover", className)}
+      className={cn("cover-light size-full object-cover", className)}
+      style={lightStyle(title.light)}
     />
   );
 }
```

- [x] **Step 4: Run the tests again**

Run: `TEST_DATABASE_URL="$E2E_DB" pnpm exec playwright test cover-light --project=w360 --project=w768 --project=w1280`, then `pnpm check`
Expected: 5 passed, which are 3 tests and 2 logins; lint, types, format and 757 unit tests pass. The new test in `admin-cover.spec.ts` runs with the whole suite in task 6.

- [x] **Step 5: Commit**

```bash
git add src e2e
git commit -m "feat(ui): light from the colours of a cover instead of a blurred copy"
```

---

### Task 5: Look at every page

**Files:**
- Modify: `scripts/draw-covers.ts`, `scripts/check-look.ts`

**Interfaces:**
- Consumes: `readCoverColors`, `toLight`, `luminance`.

White pictures alone no longer test the light, because it comes from the database now. So the script also sets the three variables to the light of the brightest covers there can be: white and yellow. It now also measures the texts below the video player.

- [x] **Step 1: Give sample covers their colours, and measure on the brightest covers**

```diff
diff --git a/scripts/check-look.ts b/scripts/check-look.ts
--- a/scripts/check-look.ts
+++ b/scripts/check-look.ts
@@ -1,6 +1,6 @@
 /**
  * Looks at the site the way a test cannot: pictures of every page at three
- * widths, the contrast of text over a white cover, and how evenly the pages
+ * widths, the contrast of text over very bright covers, and how evenly the pages
  * scroll on a slow processor. Needs a running development server with drawn
  * covers (`scripts/draw-covers.ts`) and the accounts of `e2e/prepare-database.ts`.
  *
@@ -11,6 +11,8 @@ import { join } from "node:path";
 import { chromium, type Browser, type Page } from "@playwright/test";
 import sharp from "sharp";
 import { readE2eAccounts } from "../e2e/support/accounts";
+import { toLight } from "../src/lib/cover-light";
+import { luminance, type Rgb } from "../src/lib/oklab";
 import { messages } from "../src/messages/en";
 
 const WIDTHS = [
@@ -36,8 +38,10 @@ const ON_COVER = [
   ["home", `.hero-slide :is(h1, h2, p), [data-card] p, ${TOP_BAR}`],
   ["comic", `article header :is(h1, p, p > span), ${TOP_BAR}`],
   ["album", `article header :is(h1, p), ${TOP_BAR}`],
-  ["video", TOP_BAR],
+  ["video", `article :is(h1, p, .tabular-nums), ${TOP_BAR}`],
 ] as const;
+/** The brightest covers there can be: the picture and the light it gives. */
+const BRIGHT = { white: "#ffffff", yellow: "#ffe600" } as const;
 const MIN_CONTRAST = 4.5;
 const SETTLE_MS = 1500;
 const SLOWDOWN = 4;
@@ -60,15 +64,6 @@ async function signIn(browser: Browser) {
   return state;
 }
 
-/** WCAG relative luminance of an sRGB colour, 0 to 1. */
-function luminance([r, g, b]: number[]): number {
-  const part = (value: number) => {
-    const v = value / 255;
-    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
-  };
-  return 0.2126 * part(r!) + 0.7152 * part(g!) + 0.0722 * part(b!);
-}
-
 /** The text with the lowest contrast against what is really behind it. */
 async function lowestContrast(page: Page, selector: string) {
   const texts = await page.locator(selector).evaluateAll((elements) => {
@@ -111,13 +106,15 @@ async function lowestContrast(page: Page, selector: string) {
         .removeAlpha()
         .raw()
         .toBuffer({ resolveWithObject: true });
-      let lightest = [0, 0, 0];
+      let lightest: Rgb = [0, 0, 0];
       for (let i = 0; i < data.length; i += info.channels) {
-        const pixel = [data[i]!, data[i + 1]!, data[i + 2]!];
+        const pixel: Rgb = [data[i]!, data[i + 1]!, data[i + 2]!];
         if (luminance(pixel) > luminance(lightest)) lightest = pixel;
       }
       const alpha = color[3]! / 255;
-      const seen = lightest.map((v, i) => color[i]! * alpha + v * (1 - alpha));
+      const mix = (i: 0 | 1 | 2) =>
+        color[i]! * alpha + lightest[i] * (1 - alpha);
+      const seen: Rgb = [mix(0), mix(1), mix(2)];
       const ratio = (luminance(seen) + 0.05) / (luminance(lightest) + 0.05);
       return { text, ratio };
     }),
@@ -129,12 +126,6 @@ async function main() {
   mkdirSync(out, { recursive: true });
   const browser = await chromium.launch();
   const storageState = await signIn(browser);
-  const white = await sharp({
-    create: { width: 60, height: 90, channels: 3, background: "#fff" },
-  })
-    .webp()
-    .toBuffer();
-
   let enough = true;
   await Promise.all(
     WIDTHS.map(async ({ name, width, height }) => {
@@ -148,20 +139,34 @@ async function main() {
         await page.waitForTimeout(SETTLE_MS);
         await page.screenshot({ path: join(out, `${key}-${name}.png`) });
       }
+      for (const [colour, hex] of Object.entries(BRIGHT)) {
+        const body = await sharp({
+          create: { width: 60, height: 90, channels: 3, background: hex },
+        })
+          .webp()
+          .toBuffer();
+        await page.unroute("**/covers/**");
         await page.route("**/covers/**", (route) =>
-        route.fulfill({ contentType: "image/webp", body: white }),
+          route.fulfill({ contentType: "image/webp", body }),
         );
         for (const [key, selector] of ON_COVER) {
           await page.goto(base + PAGES[key]);
+          const light = toLight(hex);
+          await page.addStyleTag({
+            content: `.cover-light { --light-1: ${light} !important; --light-2: ${light} !important; --light-3: ${light} !important }`,
+          });
           await page.waitForTimeout(SETTLE_MS);
-        await page.screenshot({ path: join(out, `white-${key}-${name}.png`) });
+          await page.screenshot({
+            path: join(out, `${colour}-${key}-${name}.png`),
+          });
           const lowest = await lowestContrast(page, selector);
           if (!lowest) throw new Error(`No text found on ${key} at ${name}`);
           enough &&= lowest.ratio >= MIN_CONTRAST;
           console.log(
-          `${key} ${name}: ${lowest.ratio.toFixed(1)} : 1 on a white cover, "${lowest.text}"`,
+            `${key} ${name}: ${lowest.ratio.toFixed(1)} : 1 on a ${colour} cover, "${lowest.text}"`,
           );
         }
+      }
       await context.close();
     }),
   );
diff --git a/scripts/draw-covers.ts b/scripts/draw-covers.ts
--- a/scripts/draw-covers.ts
+++ b/scripts/draw-covers.ts
@@ -9,6 +9,7 @@ import { dirname } from "node:path";
 import { PrismaPg } from "@prisma/adapter-pg";
 import sharp from "sharp";
 import { PrismaClient } from "../src/generated/prisma/client";
+import { readCoverColors } from "../src/server/images/read-colors";
 
 type Sky = [
   top: string,
@@ -149,11 +150,15 @@ async function main() {
     const coverKey = `covers/${title.id}/${randomUUID()}.webp`;
     const path = `.dev-storage/public/${coverKey}`;
     await mkdir(dirname(path), { recursive: true });
-    await writeFile(
-      path,
-      await sharp(Buffer.from(svg)).webp({ quality: 84 }).toBuffer(),
-    );
-    await db.title.update({ where: { id: title.id }, data: { coverKey } });
+    const picture = await sharp(Buffer.from(svg))
+      .webp({ quality: 84 })
+      .toBuffer();
+    await writeFile(path, picture);
+    const coverColors = await readCoverColors(picture);
+    await db.title.update({
+      where: { id: title.id },
+      data: { coverKey, coverColors, coverColorsKey: coverKey },
+    });
   }
   await db.$disconnect();
   console.log(`${titles.length} covers drawn`);
```

- [x] **Step 2: Start the sample site and run the script**

```bash
pnpm exec tsx e2e/prepare-database.ts && pnpm exec tsx scripts/draw-covers.ts
pnpm exec next dev -p 3300    # in the background
pnpm exec tsx scripts/check-look.ts http://localhost:3300 <folder outside the repository>
```

Expected: `Contrast: enough` (at least 4.5 : 1 everywhere) and 95% of the frames within 20 ms on home, Browse and the comic.

- [x] **Step 3: Look at the pictures** of home, Browse, comic, video and album at 360, 768 and 1280 px. The light must look like the cover, no page may be without light, and no gradient may show an edge. Compare them with phase 18: only the light may differ.

- [x] **Step 4: See the job fill in covers that exist already**, as it will on the live site. Empty the colours in the sample database, wait a little over a minute and count:

```bash
docker exec own_space-db-1 psql -U app -d comic_video_phase19_test -c "UPDATE \"Title\" SET \"coverColors\" = '{}', \"coverColorsKey\" = NULL"
sleep 75
docker exec own_space-db-1 psql -U app -d comic_video_phase19_test -c "SELECT type, count(*), count(\"coverColorsKey\") FROM \"Title\" GROUP BY type"
```

Expected: every comic and video has colours. The three sample albums have none, because their photos are no files. Then stop the server you started.

- [x] **Step 5: Commit**

```bash
git add scripts
git commit -m "chore: sample covers with colours, and contrast on the brightest covers"
```

---

### Task 6: The whole suite, the plan and the owner's phone

**Files:**
- Modify: `PLAN.md`, `docs/superpowers/plans/2026-12-29-phase-19-cover-colours.md`

- [x] **Step 1: Run everything**

```bash
pnpm check
(pnpm exec vitest run --project db --shard=1/2) & (TEST_DATABASE_URL="$E2E_DB" pnpm exec vitest run --project db --shard=2/2) & wait
TEST_DATABASE_URL="$E2E_DB" caffeinate -i pnpm exec playwright test --workers=3
```

Look at free memory and disk space first; the browser suite takes six to ten minutes. Expected: no failure and no "flaky" test.

The production build refuses the local drivers of `.env`, so give it the made-up values of the `Dockerfile`:

```bash
APP_ORIGIN=https://example.invalid NEXT_PUBLIC_CDN_URL=https://cdn.example.invalid B2_ENDPOINT=https://b2.example.invalid \
  DATABASE_URL=postgresql://build:build@localhost:5432/build SESSION_SECRET=build-time-placeholder-not-a-secret-000 \
  CONTACT_EMAIL=build@example.invalid STORAGE_DRIVER=b2 B2_REGION=build B2_KEY_ID=build B2_APPLICATION_KEY=build \
  B2_PRIVATE_BUCKET=build B2_PUBLIC_BUCKET=build VIDEO_DRIVER=bunny BUNNY_LIBRARY_ID=build BUNNY_API_KEY=build \
  BUNNY_WEBHOOK_SECRET=build BUNNY_TOKEN_KEY=build pnpm build
```

Expected: it ends with the list of routes and exit code 0.

- [x] **Step 2: Add phase 19 to `PLAN.md`**, after phase 18. Tick a line only when its check has passed.

```markdown
### Phase 19: Colours from the cover
Design: `docs/superpowers/specs/2026-12-29-cover-colours-design.md`.
Plan: `docs/superpowers/plans/2026-12-29-phase-19-cover-colours.md`.

- [ ] Three colours read from each cover, stored with the picture they are from
- [ ] A job that keeps them up to date, also for covers that exist already
- [ ] Light on pages and cards without a blur, with a limit for text
- [ ] Contrast on the brightest covers, and frame times on a slow processor
- [ ] Owner: try home, a comic, a video and an album on your own phone
- [ ] Owner: allow the push to `main`, which updates the live site
```

Under it, a "Notes" list with the real numbers of step 1 and of task 5.

- [x] **Step 3: Commit**

```bash
git add PLAN.md docs
git commit -m "docs: record phase 19"
```

- [ ] **Step 4: Stop and ask the owner to try it.** With their OK, open the sample site on the home network as in phase 18 and give them the address and the sample login. Switch it off afterwards.

- [ ] **Step 5: Release, only after the owner allows it.** Merge into `main` and push. GitHub runs the checks and updates the server, which backs up the database first because there is a new migration.

- [ ] **Step 6: Check the live site.** The deploy job must end with `OK: <commit> deployed`. For the first minutes pages have a plain background; the owner looks again after about five minutes. If light is still missing, the app's log says why: `cover.colors_read` with a number, `cover.colors_failed` with a title id, or `job.turn_failed` for `cover.colors`.

**Going back:** bring `src`, `e2e` and `scripts` back to the state of phase 18 in a new commit and push it, with the owner's OK. Keep `prisma/` as it is: the database already has the migration, and the old code ignores the two columns.
