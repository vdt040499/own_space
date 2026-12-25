/** Colours for one generated placeholder cover. */
export type CoverPalette = {
  /** Top-left gradient stop. */
  from: string;
  /** Bottom-right gradient stop. */
  to: string;
  /** Colour for shapes and the initial letter drawn on top. */
  ink: string;
};

/** Warm, cinematic pairs (poster inks), no purple. */
export const COVER_PALETTES: readonly CoverPalette[] = [
  { from: "#F5B544", to: "#B4441F", ink: "#2B1206" }, // marigold to rust
  { from: "#E86A4A", to: "#5A1A2B", ink: "#FFE3C2" }, // coral to oxblood
  { from: "#2F7F7A", to: "#0F2A33", ink: "#F7D9A8" }, // teal to deep sea
  { from: "#D9C9A3", to: "#6B5A3A", ink: "#1E1810" }, // parchment to umber
  { from: "#C23B3B", to: "#2A0E10", ink: "#F5B544" }, // cinema red to black
  { from: "#4C7A3D", to: "#172615", ink: "#EADFB4" }, // moss to forest
  { from: "#3A6EA5", to: "#101C33", ink: "#FFD27A" }, // dusk blue to night
  { from: "#E8A87C", to: "#8A3B26", ink: "#22110A" }, // peach to clay
  { from: "#8C8C7A", to: "#24241D", ink: "#F2EFE8" }, // stone to slate
  { from: "#F2D16B", to: "#3D5A40", ink: "#1C2410" }, // straw to pine
];

/** The drawings a placeholder cover can have. */
export const COVER_COMPOSITIONS = [
  "spotlight",
  "halftone",
  "sunburst",
  "panels",
] as const;
export type CoverComposition = (typeof COVER_COMPOSITIONS)[number];

/** 32-bit FNV-1a hash, always a non-negative integer. */
export function hashSeed(seed: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash;
}

/**
 * Picks a stable palette for a seed (usually the title slug), so a title
 * keeps the same placeholder cover on every page.
 *
 * @param seed - Any string; an empty string is allowed.
 * @returns One entry of {@link COVER_PALETTES} (same object for same seed).
 */
export function pickPalette(seed: string): CoverPalette {
  // The modulo is always a valid index of a non-empty array.
  return COVER_PALETTES[hashSeed(seed) % COVER_PALETTES.length]!;
}

/** Picks a stable drawing for a seed, independent of its palette. */
export function pickComposition(seed: string): CoverComposition {
  const index =
    Math.floor(hashSeed(seed) / COVER_PALETTES.length) %
    COVER_COMPOSITIONS.length;
  return COVER_COMPOSITIONS[index]!;
}
