import { describe, expect, it } from "vitest";
import { START, cropOf, moveBy, zoomTo, type Framing } from "./cover-crop";

const WIDE = 16 / 9;
const POSTER = 2 / 3;

/** Rounded, so 0.1 + 0.2 does not matter. */
const rounded = (framing: Framing, image: number, frame: number) =>
  Object.values(cropOf(framing, image, frame)).map((n) => +n.toFixed(4));

describe("cropOf", () => {
  it("keeps the whole picture when it has the frame's shape", () => {
    expect(rounded(START, WIDE, WIDE)).toEqual([0, 0, 1, 1]);
  });

  it("starts in the middle and fills the frame", () => {
    // A square in 2:3 loses its sides, in 16:9 its top and bottom.
    expect(rounded(START, 1, POSTER)).toEqual([0.1667, 0, 0.6667, 1]);
    expect(rounded(START, 1, WIDE)).toEqual([0, 0.2188, 1, 0.5625]);
  });

  it("shows a smaller part when zoomed in", () => {
    expect(rounded({ ...START, zoom: 2 }, WIDE, WIDE)).toEqual([
      0.25, 0.25, 0.5, 0.5,
    ]);
  });
});

describe("moveBy", () => {
  it("moves the picture with the pointer", () => {
    // Half a frame to the right shows what was left of the middle.
    const moved = moveBy({ ...START, zoom: 2 }, [0.5, 0], WIDE, WIDE);
    expect(rounded(moved, WIDE, WIDE)).toEqual([0, 0.25, 0.5, 0.5]);
  });

  it("stops at the edge, and comes back at once", () => {
    const far = moveBy({ ...START, zoom: 2 }, [50, -50], WIDE, WIDE);
    expect(rounded(far, WIDE, WIDE)).toEqual([0, 0.5, 0.5, 0.5]);
    const back = moveBy(far, [-0.5, 0], WIDE, WIDE);
    expect(rounded(back, WIDE, WIDE)).toEqual([0.25, 0.5, 0.5, 0.5]);
  });
});

describe("zoomTo", () => {
  it("keeps the middle, but never leaves a gap", () => {
    const corner = moveBy({ ...START, zoom: 4 }, [9, 9], WIDE, WIDE);
    expect(rounded(corner, WIDE, WIDE)).toEqual([0, 0, 0.25, 0.25]);
    expect(rounded(zoomTo(corner, 1, WIDE, WIDE), WIDE, WIDE)).toEqual([
      0, 0, 1, 1,
    ]);
  });
});
