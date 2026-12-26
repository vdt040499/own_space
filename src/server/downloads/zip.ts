import "server-only";
import { crc32 } from "node:zlib";

export type ZipFile = {
  /** Plain ASCII, which every unzip program reads the same way. */
  name: string;
  data: Uint8Array;
};

const LOCAL_HEADER = 0x04034b50;
const CENTRAL_HEADER = 0x02014b50;
const END_OF_ARCHIVE = 0x06054b50;
/** ZIP version 1.0: files that are only stored. */
const VERSION = 10;
/** Sizes and positions are 32 bits wide in the simple format. */
const MAX_ARCHIVE_BYTES = 0xffffffff;

/** The two-second clock of the ZIP format, in UTC. */
function dosDateTime(date: Date): { time: number; day: number } {
  return {
    time:
      (date.getUTCHours() << 11) |
      (date.getUTCMinutes() << 5) |
      (date.getUTCSeconds() >> 1),
    day:
      ((date.getUTCFullYear() - 1980) << 9) |
      ((date.getUTCMonth() + 1) << 5) |
      date.getUTCDate(),
  };
}

/**
 * A ZIP archive, piece by piece. Files are stored as they are: WebP does not
 * get smaller. Holds one file in memory at a time.
 *
 * @param modified - The date every file gets.
 * @throws {RangeError} When the archive passes 4 GB.
 */
export async function* zipChunks(
  files: AsyncIterable<ZipFile>,
  modified: Date,
): AsyncGenerator<Uint8Array, void> {
  const { time, day } = dosDateTime(modified);
  const directory: Buffer[] = [];
  let offset = 0;

  for await (const { name, data } of files) {
    const nameBytes = Buffer.from(name, "ascii");
    // The same 26 bytes stand in the header before the file and in the list
    // at the end.
    const shared = Buffer.alloc(26);
    shared.writeUInt16LE(VERSION, 0);
    shared.writeUInt16LE(time, 6);
    shared.writeUInt16LE(day, 8);
    shared.writeUInt32LE(crc32(data), 10);
    shared.writeUInt32LE(data.byteLength, 14);
    shared.writeUInt32LE(data.byteLength, 18);
    shared.writeUInt16LE(nameBytes.length, 22);

    const localStart = Buffer.alloc(4);
    localStart.writeUInt32LE(LOCAL_HEADER);
    const local = Buffer.concat([localStart, shared, nameBytes]);

    const centralStart = Buffer.alloc(6);
    centralStart.writeUInt32LE(CENTRAL_HEADER);
    centralStart.writeUInt16LE(VERSION, 4);
    const centralEnd = Buffer.alloc(14);
    centralEnd.writeUInt32LE(offset, 10);
    directory.push(
      Buffer.concat([centralStart, shared, centralEnd, nameBytes]),
    );

    offset += local.length + data.byteLength;
    if (offset > MAX_ARCHIVE_BYTES) {
      throw new RangeError("archive is too large");
    }
    yield local;
    yield data;
  }

  const central = Buffer.concat(directory);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(END_OF_ARCHIVE);
  end.writeUInt16LE(directory.length, 8);
  end.writeUInt16LE(directory.length, 10);
  end.writeUInt32LE(central.length, 12);
  end.writeUInt32LE(offset, 16);
  yield central;
  yield end;
}

/** Runs the generator only as fast as the reader takes the pieces. */
export function streamOf(
  chunks: AsyncGenerator<Uint8Array, void>,
): ReadableStream<Uint8Array> {
  return new ReadableStream<Uint8Array>(
    {
      async pull(controller) {
        const { done, value } = await chunks.next();
        if (done) controller.close();
        else controller.enqueue(value);
      },
      async cancel() {
        await chunks.return();
      },
    },
    // Read nothing before it is asked for.
    { highWaterMark: 0 },
  );
}
