import sharp from "sharp";
import { describe, expect, it } from "vitest";
import {
  FILTERS,
  mirror,
  NO_EDIT,
  turn,
  type PhotoEdit,
} from "@/lib/photo-edit";
import { renderEdit } from "./edit-photo";

const COLOURS = { red: "#f00", green: "#0f0", blue: "#00f", white: "#fff" };
type Colour = keyof typeof COLOURS;

const block = (background: string, width: number, height: number) =>
  sharp({ create: { width, height, channels: 3, background } })
    .png()
    .toBuffer();

/** 400 x 200: red and green above, blue and white below. */
async function quarters(): Promise<Buffer> {
  const part = async (colour: Colour, left: number, top: number) => ({
    input: await block(COLOURS[colour], 200, 100),
    left,
    top,
  });
  return sharp(await block("#000", 400, 200))
    .composite([
      await part("red", 0, 0),
      await part("green", 200, 0),
      await part("blue", 0, 100),
      await part("white", 200, 100),
    ])
    .webp({ lossless: true })
    .toBuffer();
}

async function pixels(file: Buffer) {
  const { data, info } = await sharp(file)
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return (x: number, y: number) => {
    const at =
      (Math.floor(y * info.height) * info.width + Math.floor(x * info.width)) *
      info.channels;
    return [data[at]!, data[at + 1]!, data[at + 2]!] as const;
  };
}

const nameOf = ([r, g, b]: readonly [number, number, number]): Colour =>
  r > 128 ? (g > 128 ? "white" : "red") : g > 128 ? "green" : "blue";

/** The colours in the four corners: above left and right, below left and right. */
async function corners(file: Buffer): Promise<Colour[]> {
  const at = await pixels(file);
  return [
    nameOf(at(0.1, 0.1)),
    nameOf(at(0.9, 0.1)),
    nameOf(at(0.1, 0.9)),
    nameOf(at(0.9, 0.9)),
  ];
}

const render = async (edit: Partial<PhotoEdit>) =>
  (await renderEdit(await quarters(), { ...NO_EDIT, ...edit })).large;

describe("renderEdit", () => {
  it("turns to the right", async () => {
    const out = await render({ turns: 1 });
    expect(out).toMatchObject({ width: 200, height: 400 });
    expect(await corners(out.data)).toEqual(["blue", "red", "white", "green"]);
  });

  it("mirrors what was on screen, also after a turn", async () => {
    const mirrored = await render(mirror(NO_EDIT));
    expect(await corners(mirrored.data)).toEqual([
      "green",
      "red",
      "white",
      "blue",
    ]);
    const both = await render(mirror(turn(NO_EDIT, "right")));
    expect(await corners(both.data)).toEqual(["red", "blue", "green", "white"]);
  });

  it("crops the picture as it is after turning", async () => {
    const crop = { left: 0, top: 0.5, width: 1, height: 0.5 };
    const out = await render({ turns: 1, crop });
    expect(out).toMatchObject({ width: 200, height: 200 });
    expect(await corners(out.data)).toEqual([
      "white",
      "green",
      "white",
      "green",
    ]);
  });

  it.each([-15, -3, 0.5, 15])(
    "straightens by %s degrees without dark corners",
    async (angle) => {
      const white = await block("#fff", 401, 200);
      const { large } = await renderEdit(white, { ...NO_EDIT, angle });
      expect(large.width).toBeLessThan(401);
      expect(large.width / large.height).toBeCloseTo(2, 0);
      const at = await pixels(large.data);
      for (const [x, y] of [
        [0, 0],
        [0.999, 0],
        [0, 0.999],
        [0.999, 0.999],
      ] as const) {
        expect(Math.min(...at(x, y))).toBeGreaterThan(245);
      }
    },
  );

  it("turns clockwise for a positive angle", async () => {
    const { data } = await render({ angle: 15 });
    const at = await pixels(data);
    // The line between above and below now runs down to the right.
    expect(nameOf(at(0.02, 0.45))).toBe("blue");
    expect(nameOf(at(0.98, 0.55))).toBe("green");
  });

  it("changes the colours of both files", async () => {
    const { large, thumb } = await renderEdit(await quarters(), {
      ...NO_EDIT,
      tone: FILTERS.mono,
    });
    for (const file of [large, thumb]) {
      const [r, g, b] = (await pixels(file.data))(0.1, 0.1);
      expect(Math.max(r, g, b) - Math.min(r, g, b)).toBeLessThan(4);
    }
  });

  it("keeps transparency", async () => {
    const input = await sharp({
      create: {
        width: 50,
        height: 50,
        channels: 4,
        background: { r: 200, g: 0, b: 0, alpha: 0.5 },
      },
    })
      .webp({ lossless: true })
      .toBuffer();
    const { large } = await renderEdit(input, {
      ...NO_EDIT,
      angle: 4,
      tone: FILTERS.vivid,
    });
    const { channels } = await sharp(large.data).stats();
    expect(channels).toHaveLength(4);
    expect(channels[3]!.mean).toBeCloseTo(128, -1);
  });

  it("refuses a file that is not a picture", async () => {
    await expect(
      renderEdit(Buffer.from("not a picture"), NO_EDIT),
    ).rejects.toMatchObject({ code: "invalid_type" });
  });
});
