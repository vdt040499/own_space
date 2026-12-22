import { describe, expect, it } from "vitest";
import { makeImage } from "../../../test/fixtures/images";
import { detectImageType } from "./detect-type";

describe("detectImageType", () => {
  it("detects JPEG, PNG and WebP by their first bytes", async () => {
    expect(
      detectImageType(await makeImage({ width: 8, height: 8, format: "jpeg" })),
    ).toBe("image/jpeg");
    expect(
      detectImageType(await makeImage({ width: 8, height: 8, format: "png" })),
    ).toBe("image/png");
    expect(
      detectImageType(await makeImage({ width: 8, height: 8, format: "webp" })),
    ).toBe("image/webp");
  });

  it("returns null for text pretending to be a jpg", () => {
    expect(
      detectImageType(Buffer.from("hello, I am text pretending to be a jpg")),
    ).toBeNull();
  });

  it("returns null for a GIF header", () => {
    expect(detectImageType(Buffer.from("GIF89a\x01\x00\x01\x00"))).toBeNull();
  });

  it("returns null for an empty or too short buffer", () => {
    expect(detectImageType(new Uint8Array(0))).toBeNull();
    expect(detectImageType(new Uint8Array([0xff, 0xd8]))).toBeNull();
  });

  it("does not take a RIFF file that is not WebP", () => {
    expect(detectImageType(Buffer.from("RIFF\0\0\0\0WAVEfmt "))).toBeNull();
  });
});
