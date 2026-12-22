import { describe, expect, it } from "vitest";
import { READER_WIDTHS, parseReaderWidth } from "./reader-width";

describe("parseReaderWidth", () => {
  it.each([null, "", "huge", "MEDIUM", "__proto__", "toString"])(
    "falls back to medium for %j",
    (raw) => {
      expect(parseReaderWidth(raw)).toBe("medium");
    },
  );

  it.each(Object.keys(READER_WIDTHS))("keeps the valid value %s", (key) => {
    expect(parseReaderWidth(key)).toBe(key);
  });
});
