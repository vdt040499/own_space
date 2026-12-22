import { describe, expect, it } from "vitest";
import { routes } from "./routes";

describe("routes.title", () => {
  it("builds the title path from a slug", () => {
    expect(routes.title("dac-sac")).toBe("/titles/dac-sac");
  });

  it("encodes unsafe characters", () => {
    expect(routes.title("a b")).toBe("/titles/a%20b");
  });
});
