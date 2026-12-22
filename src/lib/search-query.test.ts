import { describe, expect, it } from "vitest";
import {
  escapeLike,
  hasSearchableText,
  normalizeSearchQuery,
} from "./search-query";

describe("normalizeSearchQuery", () => {
  it("trims and collapses whitespace", () => {
    expect(normalizeSearchQuery("  lantern   street ")).toBe("lantern street");
  });

  it("composes decomposed accents (NFC)", () => {
    expect(normalizeSearchQuery("Cafe\u0301")).toBe("Caf\u00e9");
  });
});

describe("hasSearchableText", () => {
  it.each(["", "   ", "!!!", "%", "_", "\\", "%%"])(
    "is false for %j (no letter or digit)",
    (q) => {
      expect(hasSearchableText(q)).toBe(false);
    },
  );

  it.each(["a", "100%", "Café", "7"])("is true for %j", (q) => {
    expect(hasSearchableText(q)).toBe(true);
  });
});

describe("escapeLike", () => {
  it("escapes backslash, percent and underscore", () => {
    expect(escapeLike("100%_a\\b")).toBe("100\\%\\_a\\\\b");
  });

  it("leaves other text alone", () => {
    expect(escapeLike("lantern street")).toBe("lantern street");
  });
});
