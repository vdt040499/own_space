import { mkdir, readFile, writeFile } from "node:fs/promises";
import sharp from "sharp";
import { buildLogoSvg, LOGO_SIZE, logoColors } from "../src/lib/logo";
import { buildIco } from "./ico";

const THEME = "src/app/globals.css";
const APP_DIR = "src/app";
const ASSETS_DIR = "src/assets/logo";
const FAVICON_SIZES = [16, 32, 48];
const APPLE_SIZE = 180;
const MANIFEST_SIZES = [192, 512];
const MASKABLE_SIZE = 512;
/** Pixels per inch for an SVG drawn at its own size. */
const SVG_BASE_DENSITY = 72;

/** Draws the SVG at its final size, so nothing is scaled up and blurred. */
const png = (svg: string, size: number): Promise<Buffer> =>
  sharp(Buffer.from(svg), { density: (SVG_BASE_DENSITY * size) / LOGO_SIZE })
    .resize(size, size)
    .png({ compressionLevel: 9 })
    .toBuffer();

/** Draws every icon file of the site from `src/lib/logo.ts`. */
async function main(): Promise<void> {
  const colors = logoColors(await readFile(THEME, "utf8"));
  const rounded = buildLogoSvg(colors);
  const fullBleed = buildLogoSvg(colors, { fullBleed: true });

  await mkdir(ASSETS_DIR, { recursive: true });
  await writeFile(`${APP_DIR}/icon.svg`, `${rounded}\n`);
  const favicons = await Promise.all(
    FAVICON_SIZES.map(async (size) => ({
      size,
      png: await png(rounded, size),
    })),
  );
  await writeFile(`${APP_DIR}/favicon.ico`, buildIco(favicons));
  await writeFile(
    `${APP_DIR}/apple-icon.png`,
    await png(fullBleed, APPLE_SIZE),
  );
  for (const size of MANIFEST_SIZES) {
    await writeFile(`${ASSETS_DIR}/icon-${size}.png`, await png(rounded, size));
  }
  await writeFile(
    `${ASSETS_DIR}/icon-maskable-${MASKABLE_SIZE}.png`,
    await png(fullBleed, MASKABLE_SIZE),
  );
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
