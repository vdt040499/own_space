import { describe, expect, it } from "vitest";
import { readZip } from "../../../test/fixtures/read-zip";
import { streamOf, zipChunks, type ZipFile } from "./zip";

const NOW = new Date("2026-12-26T10:20:30Z");

function files(count: number, failAt?: number) {
  const seen = { read: 0, closed: false };
  async function* make(): AsyncGenerator<ZipFile> {
    try {
      for (let n = 1; n <= count; n++) {
        if (n === failAt) throw new Error("storage is gone");
        seen.read += 1;
        yield { name: `a-${n}.webp`, data: Buffer.alloc(n * 100, n) };
      }
    } finally {
      seen.closed = true;
    }
  }
  return { seen, stream: streamOf(zipChunks(make(), NOW)) };
}

const bytes = async (stream: ReadableStream) =>
  Buffer.from(await new Response(stream).arrayBuffer());

describe("zip", () => {
  it("keeps names, order and content", async () => {
    const zip = readZip(await bytes(files(3).stream));
    expect(zip.map(({ name }) => name)).toEqual([
      "a-1.webp",
      "a-2.webp",
      "a-3.webp",
    ]);
    expect(zip[2]!.data.equals(Buffer.alloc(300, 3))).toBe(true);
  });

  it("writes the CRC other programs expect", async () => {
    // The check value of CRC-32 for these nine digits, from its definition.
    async function* digits() {
      yield { name: "a", data: Buffer.from("123456789") };
    }
    const zip = await bytes(streamOf(zipChunks(digits(), NOW)));
    expect(zip.readUInt32LE(14)).toBe(0xcbf43926);
  });

  it("reads one file at a time, and only when asked", async () => {
    const { seen, stream } = files(5);
    const reader = stream.getReader();
    expect(seen.read).toBe(0);
    await reader.read();
    await reader.read();
    expect(seen.read).toBe(1);
  });

  it("stops reading when the download is cancelled", async () => {
    const { seen, stream } = files(5);
    const reader = stream.getReader();
    await reader.read();
    await reader.cancel();
    expect(seen).toEqual({ read: 1, closed: true });
  });

  it("breaks off instead of leaving a file out", async () => {
    await expect(bytes(files(3, 2).stream)).rejects.toThrow("storage is gone");
  });
});
