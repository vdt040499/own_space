import type { Bucket } from "./types";

/**
 * The bucket that holds a title's cover and pages. Anyone with the address can
 * open a file in the public bucket, so owner-only images stay out of it.
 */
export function imageBucket(title: { ownerOnly: boolean }): Bucket {
  return title.ownerOnly ? "private" : "public";
}
