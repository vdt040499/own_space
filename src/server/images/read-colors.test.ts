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
