import { describe, expect, it } from "vitest";
import { isAdminPath, routes } from "./routes";

describe("routes.title", () => {
  it("builds the title path from a slug", () => {
    expect(routes.title("dac-sac")).toBe("/titles/dac-sac");
  });

  it("encodes unsafe characters", () => {
    expect(routes.title("a b")).toBe("/titles/a%20b");
  });
});

describe("routes.chapter", () => {
  it("builds the reader path with an optional page anchor", () => {
    expect(routes.chapter("lantern-street", 2.5, 7)).toBe(
      "/titles/lantern-street/chapters/2.5#page-7",
    );
    expect(routes.chapter("lantern-street", 12)).toBe(
      "/titles/lantern-street/chapters/12",
    );
  });
});

describe("routes.browseWith and routes.searchWith", () => {
  it("builds query strings and skips empty values", () => {
    expect(routes.browseWith({ type: "COMIC", genre: "fantasy" })).toBe(
      "/browse?type=COMIC&genre=fantasy",
    );
    expect(routes.browseWith({})).toBe("/browse");
    expect(routes.browseWith({ cursor: "abc" })).toBe("/browse?cursor=abc");
    expect(routes.searchWith("a b")).toBe("/search?q=a+b");
    expect(routes.searchWith("a", "c1")).toBe("/search?q=a&cursor=c1");
  });
});

describe("routes.admin and isAdminPath", () => {
  it("builds the admin paths", () => {
    expect(routes.admin.home).toBe("/admin");
    expect(routes.admin.genres).toBe("/admin/genres");
    expect(routes.admin.newTitle).toBe("/admin/titles/new");
    expect(routes.admin.title("t1")).toBe("/admin/titles/t1");
    expect(routes.admin.newChapter("t1")).toBe("/admin/titles/t1/chapters/new");
    expect(routes.admin.chapter("c1")).toBe("/admin/chapters/c1");
    expect(routes.admin.preview("c1")).toBe("/admin/chapters/c1/preview");
    expect(routes.admin.image("covers/t 1/a.webp")).toBe(
      "/admin/images/covers/t%201/a.webp",
    );
  });

  it("recognises only /admin and its children", () => {
    expect(isAdminPath("/admin")).toBe(true);
    expect(isAdminPath("/admin/genres")).toBe(true);
    expect(isAdminPath("/administrator")).toBe(false);
    expect(isAdminPath("/titles/admin")).toBe(false);
    expect(isAdminPath("/")).toBe(false);
  });
});
