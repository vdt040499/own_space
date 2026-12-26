import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { makeImage, pngDeclaring } from "../../../test/fixtures/images";
import { convertCover, convertPage, convertPhoto, ImageError } from "./convert";

const isWebp = (data: Buffer) =>
  data.subarray(0, 4).toString("ascii") === "RIFF" &&
  data.subarray(8, 12).toString("ascii") === "WEBP";

/** 1600 x 800: the left half red, the right half blue. */
const halves = () =>
  sharp({
    create: { width: 1600, height: 800, channels: 3, background: "#f00" },
  })
    .composite([
      {
        input: {
          create: { width: 800, height: 800, channels: 3, background: "#00f" },
        },
        left: 800,
        top: 0,
      },
    ])
    .jpeg()
    .toBuffer();

async function colourAt(data: Buffer, side: "left" | "right") {
  const { data: raw, info } = await sharp(data)
    .raw()
    .toBuffer({ resolveWithObject: true });
  const x = side === "left" ? 5 : info.width - 5;
  const at = (Math.floor(info.height / 2) * info.width + x) * info.channels;
  return raw[at]! > raw[at + 2]! ? "red" : "blue";
}

describe("convertPage", () => {
  it("converts a wide PNG to one WebP slice at most 1600 wide", async () => {
    const out = await convertPage(
      await makeImage({ width: 2400, height: 3000 }),
    );
    expect(out.slices).toHaveLength(1);
    expect(out.slices[0]).toMatchObject({ width: 1600, height: 2000 });
    expect(isWebp(out.slices[0]!.data)).toBe(true);
  });

  it("does not enlarge a small image", async () => {
    const out = await convertPage(
      await makeImage({ width: 800, height: 1000, format: "jpeg" }),
    );
    expect(out.slices).toHaveLength(1);
    expect(out.slices[0]).toMatchObject({ width: 800, height: 1000 });
  });

  it("cuts a long strip into equal slices no taller than 4096", async () => {
    const out = await convertPage(
      await makeImage({ width: 1600, height: 10000 }),
    );
    expect(out.slices).toHaveLength(3);
    for (const slice of out.slices) {
      expect(slice.height).toBeLessThanOrEqual(4096);
      expect((await sharp(slice.data).metadata()).height).toBe(slice.height);
    }
    expect(out.slices.reduce((sum, s) => sum + s.height, 0)).toBe(10000);
    const heights = out.slices.map((s) => s.height);
    expect(Math.max(...heights) - Math.min(...heights)).toBeLessThanOrEqual(1);
  });

  it("applies EXIF orientation", async () => {
    const out = await convertPage(
      await makeImage({
        width: 100,
        height: 50,
        format: "jpeg",
        orientation: 6,
      }),
    );
    expect(out.slices[0]).toMatchObject({ width: 50, height: 100 });
  });

  it("removes metadata from the output", async () => {
    const out = await convertPage(
      await makeImage({
        width: 100,
        height: 50,
        format: "jpeg",
        orientation: 6,
      }),
    );
    expect((await sharp(out.slices[0]!.data).metadata()).exif).toBeUndefined();
  });

  it("rejects text as invalid_type", async () => {
    await expect(
      convertPage(Buffer.from("not an image at all, just text")),
    ).rejects.toMatchObject({ name: "ImageError", code: "invalid_type" });
  });

  it("rejects a PNG with a cut-off body as decode_failed", async () => {
    const full = await makeImage({ width: 600, height: 600 });
    await expect(
      convertPage(full.subarray(0, Math.floor(full.length * 0.6))),
    ).rejects.toMatchObject({ code: "decode_failed" });
  });

  it("rejects a PNG declared 20000x20000 as too_many_pixels, fast", async () => {
    const started = Date.now();
    const error = await convertPage(pngDeclaring(20000, 20000)).catch(
      (e: unknown) => e,
    );
    expect(error).toBeInstanceOf(ImageError);
    expect(error).toMatchObject({ code: "too_many_pixels" });
    expect(Date.now() - started).toBeLessThan(2000);
  });
});

describe("convertCover", () => {
  it("scales a cover to 600 wide", async () => {
    const out = await convertCover(
      await makeImage({ width: 2000, height: 3000 }),
    );
    expect(out).toMatchObject({ width: 600, height: 900 });
    expect(isWebp(out.data)).toBe(true);
  });

  it("cuts out the chosen part before scaling", async () => {
    const out = await convertCover(await halves(), {
      left: 0.5,
      top: 0,
      width: 0.5,
      height: 1,
    });
    expect(out).toMatchObject({ width: 600, height: 600 });
    expect(await colourAt(out.data, "left")).toBe("blue");
    expect(await colourAt(out.data, "right")).toBe("blue");
  });

  it("cuts a photo turned by EXIF as it is seen, not as it is stored", async () => {
    // Orientation 6: stored red | blue, seen red above blue.
    const turned = await sharp(await halves())
      .withMetadata({ orientation: 6 })
      .jpeg()
      .toBuffer();
    const out = await convertCover(turned, {
      left: 0,
      top: 0.5,
      width: 1,
      height: 0.5,
    });
    expect(out).toMatchObject({ width: 600, height: 600 });
    expect(await colourAt(out.data, "left")).toBe("blue");
    expect(await colourAt(out.data, "right")).toBe("blue");
  });

  it("keeps a part that rounding pushes over the edge inside", async () => {
    const image = await makeImage({ width: 333, height: 101 });
    const crop = { left: 0.9999, top: 0.9999, width: 0.01, height: 0.01 };
    const out = await convertCover(image, crop);
    expect(out.width).toBeGreaterThan(0);
    expect(out.height).toBeGreaterThan(0);
  });

  it("rejects non-images", async () => {
    await expect(
      convertCover(Buffer.from("nope nope nope nope")),
    ).rejects.toMatchObject({
      code: "invalid_type",
    });
  });
});

describe("convertPhoto", () => {
  it.each([
    ["landscape", 3000, 2000, [2048, 1365], [800, 533]],
    ["portrait", 2000, 3000, [1365, 2048], [533, 800]],
  ] as const)(
    "limits the long edge of a %s photo, uncropped",
    async (_name, width, height, large, thumb) => {
      const out = await convertPhoto(
        await makeImage({ width, height, format: "jpeg" }),
      );
      expect([out.large.width, out.large.height]).toEqual(large);
      expect([out.thumb.width, out.thumb.height]).toEqual(thumb);
      expect(isWebp(out.large.data)).toBe(true);
      expect(isWebp(out.thumb.data)).toBe(true);
    },
  );

  it("does not enlarge a small photo", async () => {
    const out = await convertPhoto(
      await makeImage({ width: 600, height: 400 }),
    );
    expect(out.large).toMatchObject({ width: 600, height: 400 });
    expect(out.thumb).toMatchObject({ width: 600, height: 400 });
  });

  it("keeps a very long photo in one piece", async () => {
    const out = await convertPhoto(
      await makeImage({ width: 1000, height: 10000 }),
    );
    expect(out.large).toMatchObject({ width: 205, height: 2048 });
  });

  it("turns the photo upright and removes its metadata, GPS included", async () => {
    const upright = await makeImage({
      width: 300,
      height: 200,
      format: "jpeg",
      orientation: 6,
    });
    const original = await sharp(upright)
      .keepMetadata()
      .withExifMerge({ IFD3: { GPSLatitude: "10/1 46/1 0/1" } })
      .toBuffer();
    expect((await sharp(original).metadata()).exif).toBeDefined();

    const { large, thumb } = await convertPhoto(original);
    expect(large).toMatchObject({ width: 200, height: 300 });
    for (const file of [large, thumb]) {
      const meta = await sharp(file.data).metadata();
      expect(meta.exif).toBeUndefined();
      expect(meta.xmp).toBeUndefined();
      expect(meta.orientation).toBeUndefined();
    }
  });

  it("rejects non-images and damaged files", async () => {
    await expect(
      convertPhoto(Buffer.from("this is text, not a picture")),
    ).rejects.toMatchObject({ code: "invalid_type" });
    const full = await makeImage({ width: 600, height: 600 });
    await expect(
      convertPhoto(full.subarray(0, Math.floor(full.length * 0.6))),
    ).rejects.toMatchObject({ code: "decode_failed" });
  });
});
