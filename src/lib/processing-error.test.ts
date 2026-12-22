import { describe, expect, it } from "vitest";
import {
  encodeProcessingError,
  parseProcessingError,
} from "./processing-error";

describe("processing error", () => {
  it("round-trips a code and a page", () => {
    const text = encodeProcessingError({ code: "invalid_type", page: 3 });
    expect(parseProcessingError(text)).toEqual({
      code: "invalid_type",
      page: 3,
    });
  });

  it("round-trips a code without a page", () => {
    expect(
      parseProcessingError(encodeProcessingError({ code: "interrupted" })),
    ).toEqual({ code: "interrupted" });
  });

  it("returns null when there is no error", () => {
    expect(parseProcessingError(null)).toBeNull();
    expect(parseProcessingError("")).toBeNull();
  });

  it("turns anything unreadable into the unknown code", () => {
    expect(parseProcessingError("{")).toEqual({ code: "unknown" });
    expect(parseProcessingError('{"code":"made_up"}')).toEqual({
      code: "unknown",
    });
    expect(parseProcessingError("[]")).toEqual({ code: "unknown" });
    expect(parseProcessingError('{"code":"too_large","page":"x"}')).toEqual({
      code: "too_large",
    });
  });
});
