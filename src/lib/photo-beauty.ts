import type { Pixels } from "./photo-tone";

/**
 * Smooths skin the way beauty apps do: small differences go, edges stay. It is
 * a guided filter: around each point it asks how much the colours differ. Where
 * they hardly do, the average takes over; at eyes, hair and outlines they do.
 */

/** The filter works on a copy of about this size, which is much faster. */
const GRID_EDGE = 512;
/** How far it looks around each point, as a part of the picture's long edge. */
const RADIUS = 0.01;
/** Differences well below the root of this (in levels) count as skin texture. */
const TEXTURE = 220;
/** At the slider's end some texture stays, or skin would look like plastic. */
const MOST = 0.85;

/** Where skin lies among colours, whatever its brightness: middle and reach. */
const SKIN = { blue: 105, red: 152, blueReach: 26, redReach: 21 } as const;
const COLOURS = 3;

/** From 0 for no skin to 1. A guess by colour: warm wood and sand count too. */
function skinLikeness(red: number, green: number, blue: number): number {
  const cb = 128 - 0.1687 * red - 0.3313 * green + 0.5 * blue;
  const cr = 128 + 0.5 * red - 0.4187 * green - 0.0813 * blue;
  const away =
    ((cb - SKIN.blue) / SKIN.blueReach) ** 2 +
    ((cr - SKIN.red) / SKIN.redReach) ** 2;
  return Math.min(Math.max(2 * (1 - away), 0), 1);
}

type Blur = (
  source: Float32Array,
  width: number,
  height: number,
  radius: number,
) => Float32Array;

/** For each colour the average of every block of `step` by `step` pixels. */
function shrink(
  { data, width, height, channels }: Pixels,
  step: number,
): { planes: Float32Array[]; width: number; height: number } {
  const across = Math.ceil(width / step);
  const down = Math.ceil(height / step);
  const reds = new Float32Array(across * down);
  const greens = new Float32Array(across * down);
  const blues = new Float32Array(across * down);
  for (let y = 0, at = 0; y < height; y++) {
    const row = Math.floor(y / step) * across;
    for (let x = 0, cell = row, left = step; x < width; x++, at += channels) {
      if (left === 0) {
        cell++;
        left = step;
      }
      left--;
      reds[cell]! += data[at]!;
      greens[cell]! += data[at + 1]!;
      blues[cell]! += data[at + 2]!;
    }
  }
  const planes = [reds, greens, blues];
  for (let i = 0; i < reds.length; i++) {
    // Blocks at the right and bottom edge may be cut off.
    const wide = Math.min(step, width - (i % across) * step);
    const high = Math.min(step, height - Math.floor(i / across) * step);
    for (const plane of planes) plane[i]! /= wide * high;
  }
  return { planes, width: across, height: down };
}

/** The filter for one colour: the result is `slope * value + base`. */
function fit(
  plane: Float32Array,
  blurred: (source: Float32Array) => Float32Array,
): readonly [slope: Float32Array, base: Float32Array] {
  // Plain loops: `map` on this many numbers takes most of the time.
  const slope = new Float32Array(plane.length);
  for (let i = 0; i < plane.length; i++) slope[i] = plane[i]! ** 2;
  const squares = blurred(slope);
  const mean = blurred(plane);
  const base = new Float32Array(plane.length);
  for (let i = 0; i < plane.length; i++) {
    const spread = Math.max(0, squares[i]! - mean[i]! ** 2);
    slope[i] = spread / (spread + TEXTURE);
    base[i] = mean[i]! * (1 - slope[i]!);
  }
  return [blurred(slope), blurred(base)];
}

/**
 * Changes `picture` in place. Its data must round and clamp by itself.
 *
 * @param strength - From 0 to 1.
 * @param edge - Long edge of the whole picture before cropping, in its pixels,
 *   so a small preview is smoothed as much as the saved photo.
 * @param blur - The average around each value.
 */
export function smoothSkin(
  picture: Pixels & { data: Uint8ClampedArray },
  strength: number,
  edge: number,
  blur: Blur,
): void {
  const { data, width, height, channels } = picture;
  const step = Math.max(1, Math.round(edge / GRID_EDGE));
  const grid = shrink(picture, step);
  const radius = Math.max(1, Math.round((edge / step) * RADIUS));
  const blurred = (source: Float32Array) =>
    blur(source, grid.width, grid.height, radius);

  const [reds, greens, blues] = grid.planes as [
    Float32Array,
    Float32Array,
    Float32Array,
  ];
  const likely = new Float32Array(reds.length);
  for (let i = 0; i < likely.length; i++) {
    likely[i] = skinLikeness(reds[i]!, greens[i]!, blues[i]!);
  }
  // Softened, so there is no line where skin begins.
  const skin = blurred(likely);
  const fits = grid.planes.map((plane) => fit(plane, blurred));

  // Skin, then slope and base of each colour, side by side for every cell.
  const layers = [skin, ...fits.flat()];
  const count = layers.length;
  const row = new Float32Array(grid.width * count);

  // Every pixel lies between the middles of four cells. Which columns, and how
  // far between them, is the same in all rows.
  const [lefts, rights] = [new Uint32Array(width), new Uint32Array(width)];
  const shares = new Float32Array(width);
  const place = (at: number, cells: number) =>
    Math.min(Math.max((at + 0.5) / step - 0.5, 0), cells - 1);
  for (let x = 0; x < width; x++) {
    const u = place(x, grid.width);
    const cell = Math.floor(u);
    lefts[x] = cell * count;
    rights[x] = Math.min(cell + 1, grid.width - 1) * count;
    shares[x] = u - cell;
  }

  const most = strength * MOST;
  for (let y = 0, at = 0; y < height; y++) {
    const v = place(y, grid.height);
    const cell = Math.floor(v);
    const above = cell * grid.width;
    const below = Math.min(cell + 1, grid.height - 1) * grid.width;
    const share = v - cell;
    for (let n = 0; n < count; n++) {
      const layer = layers[n]!;
      for (let x = 0; x < grid.width; x++) {
        const from = layer[above + x]!;
        row[x * count + n] = from + (layer[below + x]! - from) * share;
      }
    }
    for (let x = 0; x < width; x++, at += channels) {
      const left = lefts[x]!;
      const right = rights[x]!;
      const part = shares[x]!;
      const here = row[left]! + (row[right]! - row[left]!) * part;
      if (here <= 0) continue;
      const amount = here * most;
      for (let colour = 0, n = 1; colour < COLOURS; colour++, n += 2) {
        const slope =
          row[left + n]! + (row[right + n]! - row[left + n]!) * part;
        const base =
          row[left + n + 1]! +
          (row[right + n + 1]! - row[left + n + 1]!) * part;
        const value = data[at + colour]!;
        data[at + colour] = value + (slope * value + base - value) * amount;
      }
    }
  }
}
