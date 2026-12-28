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

  it("turns rosy, or away from it", () => {
    const rosy = first(picture([120, 120, 120]), { rosy: 60 });
    expect(rosy[0]).toBeGreaterThan(rosy[1]!);
    expect(rosy[2]).toBeGreaterThan(rosy[1]!);
    const green = first(picture([120, 120, 120]), { rosy: -60 });
    expect(green[1]).toBeGreaterThan(green[0]!);
  });

  it("lets bright places glow and leaves black alone", () => {
    expect(first(picture([0, 0, 0]), { glow: 100 })).toEqual([0, 0, 0]);
    const [bright] = first(picture([180, 180, 180]), { glow: 100 });
    const [dark] = first(picture([40, 40, 40]), { glow: 100 });
    expect(bright! - 180).toBeGreaterThan(10);
    expect(dark! - 40).toBeLessThan(5);
  });
});

describe("smoothing skin", () => {
  const SKINS = {
    light: [230, 190, 170],
    middle: [195, 145, 115],
    dark: [115, 75, 55],
  } as const;
  /** Every second column is a little brighter, like pores. */
  const pores = (colour: readonly number[], by = 8) =>
    picture(
      (x) => colour.map((value) => value + (x % 2 === 0 ? by : -by)),
      60,
      60,
    );
  /** How far neighbours in the middle of the picture are apart. */
  const texture = ({ data, width, channels }: Pixels) => {
    const at = (30 * width + 30) * channels;
    return Math.abs(data[at]! - data[at + channels]!);
  };
  const smooth = (pixels: Pixels) => {
    applyTone(
      pixels,
      { ...NO_EDIT.tone, smoothness: 100 },
      { edge: 200, scale: 1 },
    );
    return pixels;
  };

  it.each(Object.entries(SKINS))("takes texture off %s skin", (_, colour) => {
    expect(texture(smooth(pores(colour)))).toBeLessThan(9);
  });

  it("leaves grass, sky and grey as they are", () => {
    for (const colour of [
      [70, 140, 60],
      [90, 150, 220],
      [130, 130, 130],
    ]) {
      expect(texture(smooth(pores(colour)))).toBe(16);
    }
  });

  it("keeps the edge between skin and hair", () => {
    const [skin, hair] = [
      [215, 170, 145],
      [40, 28, 24],
    ];
    const { data } = smooth(picture((x) => (x < 30 ? skin : hair), 60, 60));
    const row = 30 * 60 * 3;
    expect(data[row + 29 * 3]).toBeGreaterThan(195);
    expect(data[row + 30 * 3]).toBeLessThan(65);
  });

  it("does not change the colour of even skin", () => {
    const { data } = smooth(picture(SKINS.middle, 60, 60));
    expect([...data.slice(0, 3)]).toEqual([...SKINS.middle]);
  });
});
