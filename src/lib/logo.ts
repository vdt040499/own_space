/** Side of the square the logo is drawn in. */
export const LOGO_SIZE = 64;
export const LOGO_VIEW_BOX = `0 0 ${LOGO_SIZE} ${LOGO_SIZE}`;
/** The dark rounded tile behind the panels. */
export const LOGO_TILE = { x: 2, y: 2, width: 60, height: 60, rx: 13 } as const;
/** An outline in the panel's own colour: it rounds the corners. */
export const LOGO_CORNER_WIDTH = 2.5;

type PanelColor = "foreground" | "primary";

/** A comic page: a tall panel, a small one, and a play button as the last. */
export const LOGO_PANELS: { d: string; color: PanelColor }[] = [
  { d: "M13 13H32L27 51H13Z", color: "foreground" },
  { d: "M39 13H51V24H37.55Z", color: "foreground" },
  { d: "M36.57 31.5L51.5 41.25L34 51Z", color: "primary" },
];

/**
 * Size of the panels on a home screen icon. Android may cut the icon down to a
 * circle, and only its middle 80% is sure to stay.
 */
const FULL_BLEED_SCALE = 0.9;

export type LogoColors = Record<PanelColor | "tile", string>;

/** The theme variable behind each colour of the logo. */
const COLOR_VARIABLES: Record<keyof LogoColors, string> = {
  tile: "--secondary",
  foreground: "--foreground",
  primary: "--primary",
};

/**
 * Reads the logo's colours from the theme, so the icon files, which cannot use
 * CSS variables, still match the site.
 *
 * @param css - The text of `globals.css`.
 */
export function logoColors(css: string): LogoColors {
  const read = (variable: string): string => {
    const match = new RegExp(`${variable}:\\s*(#[0-9a-f]{6})\\b`, "i").exec(
      css,
    );
    if (!match) throw new Error(`No hex colour for ${variable} in the theme.`);
    return match[1]!;
  };
  return {
    tile: read(COLOR_VARIABLES.tile),
    foreground: read(COLOR_VARIABLES.foreground),
    primary: read(COLOR_VARIABLES.primary),
  };
}

/**
 * The logo as a stand-alone SVG file. Pages use the `SiteLogo` component.
 *
 * @param options.fullBleed - Fill the whole square, for home screens that round
 *   the corners themselves.
 */
export function buildLogoSvg(
  colors: LogoColors,
  { fullBleed = false }: { fullBleed?: boolean } = {},
): string {
  const { x, y, width, height, rx } = LOGO_TILE;
  const tile = fullBleed
    ? `<rect width="${LOGO_SIZE}" height="${LOGO_SIZE}" fill="${colors.tile}"/>`
    : `<rect x="${x}" y="${y}" width="${width}" height="${height}" rx="${rx}" fill="${colors.tile}"/>`;
  const panels = LOGO_PANELS.map(
    ({ d, color }) =>
      `<path d="${d}" fill="${colors[color]}" stroke="${colors[color]}"/>`,
  ).join("");
  const middle = LOGO_SIZE / 2;
  const scale = fullBleed
    ? ` transform="translate(${middle} ${middle}) scale(${FULL_BLEED_SCALE}) translate(${-middle} ${-middle})"`
    : "";
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${LOGO_VIEW_BOX}">${tile}` +
    `<g stroke-width="${LOGO_CORNER_WIDTH}" stroke-linejoin="round"${scale}>${panels}</g></svg>`
  );
}
