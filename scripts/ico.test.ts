import { describe, expect, it } from "vitest";
import { buildIco } from "./ico";

describe("buildIco", () => {
  it("lists every picture with its size and where its bytes are", () => {
    const small = Buffer.from("small");
    const large = Buffer.from("larger");
    const ico = buildIco([
      { size: 16, png: small },
      { size: 256, png: large },
    ]);
    // Header: reserved, type 1 (icon), two pictures.
    expect([0, 2, 4].map((at) => ico.readUInt16LE(at))).toEqual([0, 1, 2]);
    // Entries of 16 bytes; a side of 256 is written as 0.
    expect([ico[6], ico[7]]).toEqual([16, 16]);
    expect([ico[22], ico[23]]).toEqual([0, 0]);
    const picture = (entry: number) => {
      const length = ico.readUInt32LE(entry + 8);
      const offset = ico.readUInt32LE(entry + 12);
      return ico.subarray(offset, offset + length);
    };
    expect(picture(6)).toEqual(small);
    expect(picture(22)).toEqual(large);
  });
});
