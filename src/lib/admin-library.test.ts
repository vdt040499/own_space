import { describe, expect, it } from "vitest";
import { filterLibrary, libraryFilterInput } from "./admin-library";

const TITLES = [
  { id: "a", type: "COMIC", status: "PUBLISHED" },
  { id: "b", type: "VIDEO", status: "DRAFT" },
  { id: "c", type: "COMIC", status: "DRAFT" },
  { id: "d", type: "ALBUM", status: "PUBLISHED" },
] as const;

describe("filterLibrary", () => {
  it.each([
    ["all", ["a", "b", "c", "d"]],
    ["comics", ["a", "c"]],
    ["videos", ["b"]],
    ["albums", ["d"]],
    ["unpublished", ["b", "c"]],
  ] as const)("%s", (filter, ids) => {
    expect(filterLibrary(TITLES, filter).map((t) => t.id)).toEqual(ids);
  });
});

describe("libraryFilterInput", () => {
  it.each([undefined, "nope", ["videos"]])("reads %j as all", (value) => {
    expect(libraryFilterInput.parse(value)).toBe("all");
  });
});
