import { describe, expect, it } from "vitest";
import { FILTERS, NO_EDIT, type Tone } from "./photo-edit";
import { applyTone, type Pixels } from "./photo-tone";

const SIZE = { edge: 100, scale: 1 };

/** One colour over the whole picture, or one chosen for each column. */
function picture(
  colour: readonly number[] | ((x: number) => readonly number[]),
  width = 20,
  height = 10,
): Pixels {
  const at = typeof colour === "function" ? colour : () => colour;
  const channels = at(0).length;
  const data = Uint8Array.from(
    Array.from({ length: height }, () =>
      Array.from({ length: width }, (_, x) => at(x)).flat(),
    ).flat(),
  );
  return { data, width, height, channels };
}

const change = (pixels: Pixels, tone: Partial<Tone>) => {
  applyTone(pixels, { ...NO_EDIT.tone, ...tone }, SIZE);
  return pixels.data;
};
const first = (pixels: Pixels, tone: Partial<Tone>) =>
  [...change(pixels, tone)].slice(0, pixels.channels);

describe("applyTone", () => {
  it("changes nothing at zero", () => {
    const pixels = picture((x) => [x, 2 * x, 255 - x]);
    const before = [...pixels.data];
    expect([...change(pixels, {})]).toEqual(before);
  });

  it("brightens the middle and keeps black and white", () => {
    const [light] = first(picture([100, 100, 100]), { brightness: 50 });
    const [dark] = first(picture([100, 100, 100]), { brightness: -50 });
    expect(light).toBeGreaterThan(120);
    expect(dark).toBeLessThan(80);
    expect(first(picture([0, 0, 0]), { brightness: 100 })).toEqual([0, 0, 0]);
    expect(first(picture([255, 255, 255]), { brightness: -100 })).toEqual([
      255, 255, 255,
    ]);
  });

  it("moves light and dark apart, or together", () => {
    expect(first(picture([60, 60, 60]), { contrast: 50 })[0]).toBeLessThan(60);
    expect(
      first(picture([200, 200, 200]), { contrast: 50 })[0],
    ).toBeGreaterThan(200);
    expect(first(picture([60, 60, 60]), { contrast: -50 })[0]).toBeGreaterThan(
      60,
    );
  });

  it("takes all colour out, or adds some", () => {
    const [r, g, b] = first(picture([200, 100, 50]), { saturation: -100 });
    expect(r).toBe(g);
    expect(g).toBe(b);
    const more = first(picture([200, 100, 50]), { saturation: 30 });
    expect(more[0]! - more[2]!).toBeGreaterThan(150);
  });

  it("goes towards red or blue", () => {
    const warm = first(picture([120, 120, 120]), { warmth: 60 });
    expect(warm[0]).toBeGreaterThan(warm[2]!);
    const cool = first(picture([120, 120, 120]), { warmth: -60 });
    expect(cool[0]).toBeLessThan(cool[2]!);
  });

  it.each(["clarity", "sharpness"] as const)(
    "%s raises an edge and leaves a flat picture alone",
    (name) => {
      expect(first(picture([90, 120, 150]), { [name]: 100 })).toEqual([
        90, 120, 150,
      ]);
      const edge = picture((x) => (x < 10 ? [100, 100, 100] : [150, 150, 150]));
      const data = change(edge, { [name]: 100 });
      expect(data[9 * 3]).toBeLessThan(100);
      expect(data[10 * 3]).toBeGreaterThan(150);
    },
  );

  it("keeps transparency", () => {
    const pixels = picture([10, 20, 30, 77]);
    expect(first(pixels, FILTERS.vivid)[3]).toBe(77);
  });

  it("works on pictures smaller than the area it compares with", () => {
    const pixels = picture([90, 120, 150], 1, 1);
    applyTone(pixels, FILTERS.clear, { edge: 2048, scale: 1 });
    expect(pixels.data.every(Number.isFinite)).toBe(true);
    expect(pixels.data[1]).toBeGreaterThan(90);
  });
});
