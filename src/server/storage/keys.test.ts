import { describe, expect, it } from "vitest";
import {
  autoCoverKey,
  coverKey,
  isAutoCoverKey,
  isCoverUploadKeyFor,
  isImageKey,
  isPhotoUploadKeyFor,
  isUploadKeyFor,
  newCoverUploadKey,
  newPhotoUploadKey,
  newUploadKey,
  pageKey,
  photoKeys,
  UPLOAD_EXTENSIONS,
} from "./keys";

const UUID = "123e4567-e89b-12d3-a456-426614174000";

describe("storage keys", () => {
  it("builds upload keys under the chapter", () => {
    expect(newUploadKey("c1", "png")).toMatch(
      /^uploads\/c1\/[0-9a-f-]{36}\.png$/,
    );
  });

  it("tells converted images from originals", () => {
    expect(isImageKey(pageKey("t", "c", "run", 1))).toBe(true);
    expect(isImageKey(coverKey("t", "run"))).toBe(true);
    expect(isImageKey(autoCoverKey("t", "run"))).toBe(true);
    expect(isImageKey(photoKeys("t", "p", "run").thumbKey)).toBe(true);
    expect(isImageKey(newUploadKey("c", "webp"))).toBe(false);
    expect(isImageKey(newPhotoUploadKey("t", "webp"))).toBe(false);
    expect(isImageKey(newCoverUploadKey("t", "webp"))).toBe(false);
    expect(isImageKey("covers/../uploads/x.webp")).toBe(false);
    expect(isImageKey("seed/a/1.webp")).toBe(false);
  });

  it("accepts only the keys it issued for this chapter", () => {
    const good = newUploadKey("c1", "jpg");
    expect(isUploadKeyFor("c1", good)).toBe(true);
    expect(isUploadKeyFor("c2", good)).toBe(false);
    expect(isUploadKeyFor("c1", `uploads/c2/${UUID}.png`)).toBe(false);
    expect(isUploadKeyFor("c1", `uploads/c1/../x.png`)).toBe(false);
    expect(isUploadKeyFor("c1", `comics/t/c1/r/1.webp`)).toBe(false);
    expect(isUploadKeyFor("c1", `uploads/c1/${UUID}.gif`)).toBe(false);
    expect(isUploadKeyFor("c1", `uploads/c1/${UUID}.png/x`)).toBe(false);
  });

  it("builds public page and cover keys", () => {
    expect(pageKey("t", "c", "r", 3)).toBe("comics/t/c/r/3.webp");
    expect(coverKey("t", "r")).toBe("covers/t/r.webp");
  });

  it("issues photo upload keys for one album only", () => {
    const good = newPhotoUploadKey("t1", "jpg");
    expect(good).toMatch(/^uploads\/albums\/t1\/[0-9a-f-]{36}\.jpg$/);
    expect(isPhotoUploadKeyFor("t1", good)).toBe(true);
    expect(isPhotoUploadKeyFor("t2", good)).toBe(false);
    expect(isPhotoUploadKeyFor("t1", newUploadKey("t1", "jpg"))).toBe(false);
    expect(isPhotoUploadKeyFor("t1", newCoverUploadKey("t1", "jpg"))).toBe(
      false,
    );
    // An album photo is not a chapter page or a cover either.
    expect(isUploadKeyFor("t1", good)).toBe(false);
    expect(isCoverUploadKeyFor("t1", good)).toBe(false);
  });

  it("builds both public keys of a photo", () => {
    expect(photoKeys("t", "p", "r")).toEqual({
      imageKey: "albums/t/p/r/large.webp",
      thumbKey: "albums/t/p/r/thumb.webp",
    });
  });

  it("tells an automatic cover from a picked one", () => {
    expect(autoCoverKey("t", UUID)).toBe(`covers/t/auto-${UUID}.webp`);
    expect(isAutoCoverKey(autoCoverKey("t", UUID))).toBe(true);
    expect(isAutoCoverKey(coverKey("t", UUID))).toBe(false);
    expect(isAutoCoverKey(coverKey("auto-t", UUID))).toBe(false);
  });

  it("issues cover upload keys per title", () => {
    const key = newCoverUploadKey("t1", "webp");
    expect(key).toMatch(/^uploads\/covers\/t1\/[0-9a-f-]{36}\.webp$/);
    expect(isCoverUploadKeyFor("t1", key)).toBe(true);
    expect(isCoverUploadKeyFor("t2", key)).toBe(false);
    expect(isCoverUploadKeyFor("t1", newUploadKey("t1", "png"))).toBe(false);
  });

  it("maps accepted content types to extensions", () => {
    expect(UPLOAD_EXTENSIONS).toEqual({
      "image/jpeg": "jpg",
      "image/png": "png",
      "image/webp": "webp",
    });
  });
});
