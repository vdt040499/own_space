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
