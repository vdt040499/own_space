import { describe, expect, it } from "vitest";
import { signDevUpload, verifyDevUpload } from "./dev-signature";

const SECRET = "s".repeat(32);
const NOW = 1_000_000;

describe("dev upload signature", () => {
  const key = "uploads/c1/a.png";
  const exp = NOW + 600;

  it("verifies a good signature", () => {
    const sig = signDevUpload(key, exp, SECRET);
    expect(verifyDevUpload(key, exp, sig, NOW, SECRET)).toBe(true);
  });

  it("rejects a changed key, expiry or secret", () => {
    const sig = signDevUpload(key, exp, SECRET);
    expect(verifyDevUpload("uploads/c1/b.png", exp, sig, NOW, SECRET)).toBe(
      false,
    );
    expect(verifyDevUpload(key, exp + 1, sig, NOW, SECRET)).toBe(false);
    expect(verifyDevUpload(key, exp, sig, NOW, "t".repeat(32))).toBe(false);
  });

  it("rejects an expired signature", () => {
    const sig = signDevUpload(key, exp, SECRET);
    expect(verifyDevUpload(key, exp, sig, exp + 1, SECRET)).toBe(false);
  });

  it("rejects a signature of the wrong length without throwing", () => {
    expect(verifyDevUpload(key, exp, "abc", NOW, SECRET)).toBe(false);
    expect(verifyDevUpload(key, exp, "", NOW, SECRET)).toBe(false);
  });
});
