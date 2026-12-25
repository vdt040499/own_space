import { expect, it } from "vitest";
import { countLabel } from "./count-label";

it.each([
  [0, "0 chapters"],
  [1, "1 chapter"],
  [12, "12 chapters"],
])("labels %d", (count, text) => {
  expect(countLabel(count, { one: "chapter", many: "chapters" })).toBe(text);
});
