import { describe, expect, it } from "vitest";
import { photoHash, photoIndexFromHash } from "./photo-hash";

describe("photo hash", () => {
  it("counts from 1 in the address and from 0 in code", () => {
    expect(photoHash(4)).toBe("#photo-5");
    expect(photoIndexFromHash("#photo-5", 24)).toBe(4);
    expect(photoIndexFromHash("#photo-1", 24)).toBe(0);
  });

  it.each([
    "",
    "#",
    "#photo-",
    "#photo-0",
    "#photo-25",
    "#photo-1.5",
    "#photo-1x",
    "#page-3",
  ])("ignores %j", (hash) => {
    expect(photoIndexFromHash(hash, 24)).toBeNull();
  });
});
