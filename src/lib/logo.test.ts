import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildLogoSvg, logoColors } from "./logo";

const css = readFileSync("src/app/globals.css", "utf8");

describe("logoColors", () => {
  it("takes the colours from the theme", () => {
    expect(
      logoColors(
        ":root { --secondary: #111111; --foreground: #eeeeee; --primary: #ff9900; --primary-foreground: #000000; }",
      ),
    ).toEqual({ tile: "#111111", foreground: "#eeeeee", primary: "#ff9900" });
  });

  it("names a colour that is missing", () => {
    expect(() => logoColors(":root { --secondary: #111111; }")).toThrow(
      "--foreground",
    );
  });
});

describe("buildLogoSvg", () => {
  it("rounds the tile, or fills the square for a home screen", () => {
    const colors = logoColors(css);
    expect(buildLogoSvg(colors)).toContain("rx=");
    expect(buildLogoSvg(colors, { fullBleed: true })).not.toContain("rx=");
  });

  it("matches the icon file: run `pnpm icons` after changing the logo", () => {
    const file = readFileSync("src/app/icon.svg", "utf8");
    expect(file.trim()).toBe(buildLogoSvg(logoColors(css)));
  });
});
