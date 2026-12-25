import { describe, expect, it } from "vitest";
import {
  COVER_COMPOSITIONS,
  COVER_PALETTES,
  pickComposition,
  pickPalette,
} from "./cover-palette";

describe("pickPalette", () => {
  it("returns the same palette for the same seed", () => {
    expect(pickPalette("truyen-dac-sac")).toBe(pickPalette("truyen-dac-sac"));
  });

  it("handles an empty seed", () => {
    expect(COVER_PALETTES).toContain(pickPalette(""));
  });

  it("spreads different seeds over several palettes", () => {
    const seeds = "abcdefghijklmnopqrstuvwxyz".split("");
    const used = new Set(seeds.map(pickPalette));
    expect(used.size).toBeGreaterThanOrEqual(4);
  });
});

describe("pickComposition", () => {
  it("is stable for a seed and uses every drawing", () => {
    expect(pickComposition("a")).toBe(pickComposition("a"));
    const seeds = "abcdefghijklmnopqrstuvwxyz".split("");
    expect(new Set(seeds.map(pickComposition)).size).toBe(
      COVER_COMPOSITIONS.length,
    );
  });
});

describe("COVER_PALETTES", () => {
  it("has at least 8 palettes of 6-digit hex colours", () => {
    expect(COVER_PALETTES.length).toBeGreaterThanOrEqual(8);
    for (const p of COVER_PALETTES) {
      for (const c of [p.from, p.to, p.ink]) {
        expect(c).toMatch(/^#[0-9A-F]{6}$/i);
      }
    }
  });
});
