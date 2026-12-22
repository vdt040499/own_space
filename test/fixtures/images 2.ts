import { crc32, deflateSync } from "node:zlib";
import sharp from "sharp";

export type FixtureFormat = "jpeg" | "png" | "webp";

export interface FixtureOptions {
  width: number;
  height: number;
  format?: FixtureFormat;
  /** EXIF orientation (1-8) written into the file. */
  orientation?: number;
}

/**
 * Builds a small real image in memory, so tests need no binary fixtures.
 * A vertical gradient keeps the file from collapsing to a few bytes.
 */
export async function makeImage({
  width,
  height,
  format = "png",
  orientation,
}: FixtureOptions): Promise<Buffer> {
  const channels = 3;
  const raw = Buffer.alloc(width * height * channels);
  for (let y = 0; y < height; y++) {
    const shade = Math.floor((y / height) * 255);
    raw.fill(shade, y * width * channels, (y + 1) * width * channels);
  }
  let image = sharp(raw, { raw: { width, height, channels } });
  if (orientation) image = image.withMetadata({ orientation });
  return image.toFormat(format).toBuffer();
}

/**
 * A PNG whose header declares `width` x `height` but that holds no pixel
 * data: a few dozen bytes standing in for a decompression bomb.
 */
export function pngDeclaring(width: number, height: number): Buffer {
  const chunk = (type: string, data: Buffer): Buffer => {
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body));
    return Buffer.concat([length, body, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 0; // grayscale
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(Buffer.alloc(1))),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}
