import { describe, expect, it } from "vitest";
import { tileAfterRemoval } from "./photo-review";

describe("tileAfterRemoval", () => {
  it.each([
    ["the next photo, which took the free place", [true, true, true], 1, 1],
    ["the one before after the last photo", [true, true], 2, 1],
    ["the next photo that can be opened", [true, false, false, true], 1, 3],
    ["an earlier photo when none follows", [true, false, false], 1, 0],
  ])("shows %s", (_, viewable, removed, expected) => {
    expect(tileAfterRemoval(viewable, removed)).toBe(expected);
  });

  it("shows nothing when no photo can be opened", () => {
    expect(tileAfterRemoval([], 0)).toBeNull();
    expect(tileAfterRemoval([false, false], 1)).toBeNull();
  });
});
