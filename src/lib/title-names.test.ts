import { describe, expect, it } from "vitest";
import { slugify } from "./slug";
import { GENERAL_NAMES, NAME_THEMES, suggestNames } from "./title-names";

const none = new Set<string>();
const allNames = [
  ...GENERAL_NAMES,
  ...Object.values(NAME_THEMES).flatMap((theme) => theme.names),
];

describe("the names", () => {
  it("never give two titles the same link name", () => {
    const slugs = allNames.map(slugify);
    expect(slugs.filter((slug, i) => slugs.indexOf(slug) !== i)).toEqual([]);
    expect(slugs).not.toContain("");
  });

  it("have a keyword in one theme only", () => {
    const keywords = Object.values(NAME_THEMES).flatMap((t) => t.keywords);
    expect(keywords.filter((k, i) => keywords.indexOf(k) !== i)).toEqual([]);
    expect(keywords.map(slugify)).toEqual(keywords);
  });
});

describe("suggestNames", () => {
  it("puts the names of the chosen genre first, then the general ones", () => {
    const { names, matched } = suggestNames(["hotel"], none, 0.5);
    const own = NAME_THEMES.hotel.names;
    expect(matched).toBe(true);
    expect(new Set(names.slice(0, own.length))).toEqual(new Set(own));
    expect(new Set(names.slice(own.length))).toEqual(new Set(GENERAL_NAMES));
  });

  it("finds a keyword inside a longer genre name, but only as a whole word", () => {
    expect(suggestNames(["duo-sex"], none, 0.5).matched).toBe(true);
    expect(suggestNames(["khach-san-dem"], none, 0.5).matched).toBe(true);
    expect(suggestNames(["duolingo"], none, 0.5).matched).toBe(false);
  });

  it("takes turns between the themes when several genres are chosen", () => {
    const { names } = suggestNames(["hotel", "massage"], none, 0.5);
    const first = names.slice(0, 4);
    const from = (theme: "hotel" | "massage") =>
      first.filter((name) => NAME_THEMES[theme].names.includes(name)).length;
    expect([from("hotel"), from("massage")]).toEqual([2, 2]);
  });

  it("gives general names when no genre is chosen or none is known", () => {
    for (const slugs of [[], ["cooking"]]) {
      const { names, matched } = suggestNames(slugs, none, 0.5);
      expect(matched).toBe(false);
      expect(new Set(names)).toEqual(new Set(GENERAL_NAMES));
    }
  });

  it("leaves out names whose link name is in use", () => {
    const used = NAME_THEMES.hotel.names[0]!;
    const { names } = suggestNames(["hotel"], new Set([slugify(used)]), 0.5);
    expect(names).not.toContain(used);
  });

  it("keeps the order for one seed and changes it for another", () => {
    const order = (seed: number) => suggestNames(["hotel"], none, seed).names;
    expect(order(0.1)).toEqual(order(0.1));
    expect(order(0.1)).not.toEqual(order(0.2));
  });
});
