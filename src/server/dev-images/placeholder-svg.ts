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
