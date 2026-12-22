export type ImageType = "image/jpeg" | "image/png" | "image/webp";

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const JPEG_SIGNATURE = [0xff, 0xd8, 0xff];
/** A WebP file is "RIFF", a 4-byte size, then "WEBP". */
const RIFF = "RIFF";
const WEBP = "WEBP";
/** Bytes needed to tell the three types apart. */
export const DETECT_BYTES = 12;

const startsWith = (bytes: Uint8Array, signature: number[]): boolean =>
  bytes.length >= signature.length && signature.every((b, i) => bytes[i] === b);

const ascii = (bytes: Uint8Array, from: number, to: number): string =>
  String.fromCharCode(...bytes.subarray(from, to));

/**
 * Finds the real type of an image from its first bytes, never from the file
 * name or the type the browser claimed.
 *
 * @returns The content type, or `null` when it is not JPEG, PNG or WebP.
 */
export function detectImageType(head: Uint8Array): ImageType | null {
  if (startsWith(head, JPEG_SIGNATURE)) return "image/jpeg";
  if (startsWith(head, PNG_SIGNATURE)) return "image/png";
  if (
    head.length >= DETECT_BYTES &&
    ascii(head, 0, 4) === RIFF &&
    ascii(head, 8, 12) === WEBP
  ) {
    return "image/webp";
  }
  return null;
}
