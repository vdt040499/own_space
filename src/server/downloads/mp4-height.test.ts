import { describe, expect, it, vi } from "vitest";
import { VideoError } from "@/server/video/types";
// The real one needs a complete .env, which CI does not have.
vi.mock("@/server/env", () => ({ env: {} }));

import { createMp4Check } from "./mp4-height";

const MINUTE = 60_000;

describe("createMp4Check", () => {
  it("asks the provider once in 5 minutes for each video", async () => {
    let time = 0;
    const ask = vi.fn(async (id: string) => (id === "a" ? 720 : null));
    const check = createMp4Check(ask, () => time);
    expect([await check("a"), await check("a"), await check("b")]).toEqual([
      720,
      720,
      null,
    ]);
    await check("b");
    expect(ask).toHaveBeenCalledTimes(2);
    time = 5 * MINUTE;
    await check("a");
    expect(ask).toHaveBeenCalledTimes(3);
  });

  it("says no when the provider cannot be reached, and asks again", async () => {
    const ask = vi
      .fn<(id: string) => Promise<number | null>>()
      .mockRejectedValueOnce(new VideoError("network error"))
      .mockResolvedValue(720);
    const check = createMp4Check(ask);
    expect(await check("a")).toBeNull();
    expect(await check("a")).toBe(720);
  });

  it("does not hide a bug", async () => {
    const check = createMp4Check(() => Promise.reject(new TypeError("bug")));
    await expect(check("a")).rejects.toThrow(TypeError);
  });
});
