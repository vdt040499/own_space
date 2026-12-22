import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { makeImage, pngDeclaring } from "../../../test/fixtures/images";
import { convertCover, convertPage, ImageError } from "./convert";

const isWebp = (data: Buffer) =>
  data.subarray(0, 4).toString("ascii") === "RIFF" &&
  data.subarray(8, 12).toString("ascii") === "WEBP";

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

  it("rejects non-images", async () => {
    await expect(
      convertCover(Buffer.from("nope nope nope nope")),
    ).rejects.toMatchObject({
      code: "invalid_type",
    });
  });
});
