import { describe, expect, it } from "vitest";
import { largePosters, MOSAIC_MIN_ITEMS } from "./mosaic";

describe("largePosters", () => {
  it.each([
    [0, []],
    [4, []],
    [5, [0]],
    [6, [0, 5]],
    [15, [0]],
  ])("%d posters", (count, large) => {
    expect([...largePosters(count)]).toEqual(large);
  });

  it("always leaves the small posters in pairs", () => {
    for (let count = MOSAIC_MIN_ITEMS; count <= 50; count++) {
      expect((count - largePosters(count).size) % 2).toBe(0);
    }
  });
});
