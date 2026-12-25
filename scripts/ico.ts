const HEADER_BYTES = 6;
const ENTRY_BYTES = 16;
const TYPE_ICON = 1;
const BITS_PER_PIXEL = 32;
/** A side is one byte in the file, where 0 stands for 256. */
const SIDE_LIMIT = 256;

/**
 * Packs PNG pictures into one `.ico` file: a header, one entry per picture that
 * says where its bytes are, then the pictures. `sharp` cannot write this format.
 *
 * @param pictures - Square PNGs, at most 256 pixels wide.
 */
export function buildIco(pictures: { size: number; png: Buffer }[]): Buffer {
  const head = Buffer.alloc(HEADER_BYTES + ENTRY_BYTES * pictures.length);
  head.writeUInt16LE(TYPE_ICON, 2);
  head.writeUInt16LE(pictures.length, 4);
  let offset = head.length;
  pictures.forEach(({ size, png }, index) => {
    const entry = HEADER_BYTES + ENTRY_BYTES * index;
    head.writeUInt8(size % SIDE_LIMIT, entry);
    head.writeUInt8(size % SIDE_LIMIT, entry + 1);
    head.writeUInt16LE(1, entry + 4); // Colour planes.
    head.writeUInt16LE(BITS_PER_PIXEL, entry + 6);
    head.writeUInt32LE(png.length, entry + 8);
    head.writeUInt32LE(offset, entry + 12);
    offset += png.length;
  });
  return Buffer.concat([head, ...pictures.map(({ png }) => png)]);
}
