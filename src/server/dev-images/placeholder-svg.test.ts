import { describe, expect, it } from "vitest";
import { placeholderPageSvg, placeholderPhotoSvg } from "./placeholder-svg";

describe("placeholderPageSvg", () => {
  it("draws an svg of the stored size with the label", () => {
    const svg = placeholderPageSvg({
      width: 800,
      height: 1234,
      label: "Page 7",
    });
    expect(svg.startsWith("<svg")).toBe(true);
    expect(svg).toContain('width="800"');
    expect(svg).toContain('height="1234"');
    expect(svg).toContain("Page 7");
  });

  it("escapes markup in the label", () => {
    const svg = placeholderPageSvg({
      width: 10,
      height: 10,
      label: "<script>",
    });
    expect(svg).not.toContain("<script>");
    expect(svg).toContain("&lt;script&gt;");
  });
});

describe("placeholderPhotoSvg", () => {
  const draw = (seed: string) =>
    placeholderPhotoSvg({ width: 2048, height: 1365, seed });

  it("draws an svg of the stored size", () => {
    expect(draw("a-1")).toMatch(/^<svg [^>]*width="2048" height="1365"/);
  });

  it("gives every photo its own picture, always the same one", () => {
    expect(draw("a-1")).toBe(draw("a-1"));
    expect(draw("a-1")).not.toBe(draw("a-2"));
  });
});
