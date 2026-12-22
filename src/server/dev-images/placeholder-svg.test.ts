import { describe, expect, it } from "vitest";
import { placeholderPageSvg } from "./placeholder-svg";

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
