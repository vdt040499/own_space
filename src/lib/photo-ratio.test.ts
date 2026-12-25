import { describe, expect, it } from "vitest";
import { PHOTO_RATIOS, photoRatioClass } from "./photo-ratio";

const ratioOf = (width: number, height: number) =>
  PHOTO_RATIOS.find((r) => r.className === photoRatioClass(width, height))!
    .ratio;

describe("photoRatioClass", () => {
  it.each([
    [2048, 1365, 1.5],
    [1365, 2048, 0.6667],
    [2048, 1536, 1.3333],
    [1536, 2048, 0.75],
    [2048, 1152, 1.7778],
    [1152, 2048, 0.5625],
    [2048, 2048, 1],
    [1638, 2048, 0.8],
  ])("keeps the camera size %i x %i whole", (width, height, ratio) => {
    expect(ratioOf(width, height)).toBe(ratio);
  });

  it("picks the nearest ratio for an odd crop", () => {
    expect(ratioOf(1000, 990)).toBe(1);
    expect(ratioOf(1480, 1000)).toBe(1.5);
  });

  it("limits panoramas and narrow strips", () => {
    expect(ratioOf(8000, 1000)).toBe(3);
    expect(ratioOf(300, 3000)).toBe(0.4286);
  });
});

describe("PHOTO_RATIOS", () => {
  it("goes up in steps small enough to hide under 4% of a photo", () => {
    for (const [i, { ratio }] of PHOTO_RATIOS.entries()) {
      const next = PHOTO_RATIOS[i + 1];
      if (!next) continue;
      expect(next.ratio).toBeGreaterThan(ratio);
      // The worst photo lies half way between two entries.
      expect(Math.sqrt(next.ratio / ratio) - 1).toBeLessThan(0.04);
    }
  });
});
