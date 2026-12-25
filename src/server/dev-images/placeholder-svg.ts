import { hashSeed, pickPalette } from "@/lib/cover-palette";

const PANEL_FILL = "#1e1e27";
const BORDER_STROKE = "#2a2a35";
const TEXT_FILL = "#a3a0ab";
const BORDER_WIDTH = 8;
const LABEL_FONT_RATIO = 0.06;

const XML_ENTITIES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&apos;",
};

const escapeXml = (text: string): string =>
  text.replace(/[&<>"']/g, (c) => XML_ENTITIES[c] ?? c);

/**
 * An original placeholder page (dark panel, border, label) at the size stored
 * in the database. Used only in development, before Phase 4 uploads exist.
 */
export function placeholderPageSvg(options: {
  width: number;
  height: number;
  label: string;
}): string {
  const { width, height, label } = options;
  const fontSize = Math.round(width * LABEL_FONT_RATIO);
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
    `<rect width="100%" height="100%" fill="${PANEL_FILL}"/>`,
    `<rect x="${BORDER_WIDTH / 2}" y="${BORDER_WIDTH / 2}" width="${width - BORDER_WIDTH}" height="${height - BORDER_WIDTH}" fill="none" stroke="${BORDER_STROKE}" stroke-width="${BORDER_WIDTH}"/>`,
    `<text x="50%" y="50%" fill="${TEXT_FILL}" font-family="sans-serif" font-size="${fontSize}" text-anchor="middle" dominant-baseline="middle">${escapeXml(label)}</text>`,
    `</svg>`,
  ].join("");
}

/** Heights of the hills behind each other, as parts of the picture. */
const HILLS = [0.58, 0.7, 0.84] as const;

/**
 * An original stand-in for a photo: a sky, a low sun and three lines of hills.
 * The seed picks the colours and the shapes, so photos differ but never change.
 */
export function placeholderPhotoSvg(options: {
  width: number;
  height: number;
  seed: string;
}): string {
  const { width, height, seed } = options;
  const { from, to, ink } = pickPalette(seed);
  /** A stable number from 0 to 1 for one part of the drawing. */
  const vary = (part: string) => (hashSeed(`${seed}-${part}`) % 1000) / 1000;
  const x = (at: number) => Math.round(at * width);
  const y = (at: number) => Math.round(at * height);

  const hills = HILLS.map((top, i) => {
    const left = top + (vary(`left${i}`) - 0.5) * 0.16;
    const middle = top - vary(`middle${i}`) * 0.2;
    const right = top + (vary(`right${i}`) - 0.5) * 0.16;
    return `<path d="M0 ${y(left)} Q${x(0.25 + vary(`bend${i}`) * 0.5)} ${y(middle)} ${width} ${y(right)} V${height} H0 Z" fill="${ink}" opacity="${0.25 + i * 0.2}"/>`;
  });
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
    `<defs><linearGradient id="sky" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient></defs>`,
    `<rect width="100%" height="100%" fill="url(#sky)"/>`,
    `<circle cx="${x(0.15 + vary("sunX") * 0.7)}" cy="${y(0.25 + vary("sunY") * 0.3)}" r="${Math.round(Math.min(width, height) * 0.11)}" fill="#fff3d6" opacity="0.9"/>`,
    ...hills,
    `</svg>`,
  ].join("");
}
