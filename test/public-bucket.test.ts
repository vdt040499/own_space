import { globSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * Files that may name the public bucket. Everything else asks `imageBucket`,
 * so images of owner-only titles cannot end up where anyone can open them.
 * `deletions.ts` never writes a file: it deletes where the list says.
 */
const ALLOWED = [
  "src/app/dev-storage/[bucket]/[...key]/route.ts",
  "src/server/jobs/deletions.ts",
  "src/server/storage/b2-driver.ts",
  "src/server/storage/image-bucket.ts",
  "src/server/storage/types.ts",
];

describe("the public bucket", () => {
  it("is named only where the bucket is chosen", () => {
    const files = globSync("src/**/*.{ts,tsx}")
      .map((path) => path.replaceAll("\\", "/"))
      .filter((path) => !/\.test\.ts$|^src\/generated\//.test(path))
      .filter((path) => /["'`]public["'`]/.test(readFileSync(path, "utf8")));
    expect(files.sort()).toEqual(ALLOWED);
  });
});
