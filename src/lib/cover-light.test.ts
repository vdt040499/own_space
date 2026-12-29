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
