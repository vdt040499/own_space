import { crc32 } from "node:zlib";

const END_MARK = Buffer.from([0x50, 0x4b, 5, 6]);
const CENTRAL_SIZE = 46;
const LOCAL_SIZE = 30;

/** The files of an archive that only stores them. Throws when it is damaged. */
export function readZip(zip: Buffer): { name: string; data: Buffer }[] {
  const end = zip.lastIndexOf(END_MARK);
  if (end < 0) throw new Error("no end of archive");
  const count = zip.readUInt16LE(end + 10);
  let at = zip.readUInt32LE(end + 16);
  return Array.from({ length: count }, () => {
    const crc = zip.readUInt32LE(at + 16);
    const size = zip.readUInt32LE(at + 24);
    const nameLength = zip.readUInt16LE(at + 28);
    const local = zip.readUInt32LE(at + 42);
    const name = zip.toString(
      "ascii",
      at + CENTRAL_SIZE,
      at + CENTRAL_SIZE + nameLength,
    );
    const start = local + LOCAL_SIZE + zip.readUInt16LE(local + 26);
    const data = zip.subarray(start, start + size);
    if (crc32(data) !== crc) throw new Error(`${name} is damaged`);
    at += CENTRAL_SIZE + nameLength;
    return { name, data };
  });
}
