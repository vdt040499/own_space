import { describe, expect, it } from "vitest";
import { moveItem, naturalSortFiles } from "./page-order";

const named = (...names: string[]) => names.map((name) => ({ name }));

describe("naturalSortFiles", () => {
  it("orders numbers by value, not by character", () => {
    const sorted = naturalSortFiles(
      named("10.png", "2.png", "1.png", "Page 3.jpg"),
    );
    expect(sorted.map((f) => f.name)).toEqual([
      "1.png",
      "2.png",
      "10.png",
      "Page 3.jpg",
    ]);
  });

  it("does not change the list it was given", () => {
    const files = named("2.png", "1.png");
    naturalSortFiles(files);
    expect(files.map((f) => f.name)).toEqual(["2.png", "1.png"]);
  });
});

describe("moveItem", () => {
  it("moves an item and keeps the others in order", () => {
    expect(moveItem(["a", "b", "c"], 0, 2)).toEqual(["b", "c", "a"]);
    expect(moveItem(["a", "b", "c"], 2, 0)).toEqual(["c", "a", "b"]);
  });

  it.each([
    [-1, 0],
    [0, 3],
    [3, 0],
    [1, 1],
  ])("returns the same list for move %i to %i", (from, to) => {
    const list = ["a", "b", "c"];
    expect(moveItem(list, from, to)).toBe(list);
  });
});
