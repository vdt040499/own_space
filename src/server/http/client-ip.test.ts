import { describe, expect, it } from "vitest";
import { clientIp } from "./client-ip";

const withForwarded = (value?: string) =>
  new Headers(value === undefined ? {} : { "x-forwarded-for": value });

describe("clientIp", () => {
  it("takes the last entry, the one the reverse proxy added", () => {
    expect(clientIp(withForwarded("9.9.9.9, 1.2.3.4"))).toBe("1.2.3.4");
  });

  it("a forged prefix does not change the result", () => {
    const forged = ["5.5.5.5", "6.6.6.6, 7.7.7.7", "anything"].map((prefix) =>
      clientIp(withForwarded(`${prefix}, 1.2.3.4`)),
    );
    expect(new Set(forged)).toEqual(new Set(["1.2.3.4"]));
  });

  it("trims spaces", () => {
    expect(clientIp(withForwarded("  1.2.3.4  "))).toBe("1.2.3.4");
  });

  it("missing or blank header gives null", () => {
    expect(clientIp(withForwarded())).toBeNull();
    expect(clientIp(withForwarded(""))).toBeNull();
    expect(clientIp(withForwarded(" , "))).toBeNull();
  });
});
