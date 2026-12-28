import type { Blur } from "./photo-beauty";
import type { Pixels } from "./photo-tone";

/**
 * Makes a photo look painted, with a Kuwahara filter: each point takes the
 * average colour of the calmest of the four squares it is a corner of. Inside
 * an area that gives strokes of one colour, and since no square reaches over an
 * edge when a calmer one does not, edges stay sharp.
 */

/** Half the side of a square, as a part of the picture's long edge. */
const RADIUS = 0.004;

/**
 * Changes `picture` in place. Its data must round and clamp by itself.
 *
 * @param strength - From 0 to 1.
 * @param edge - Long edge of the whole picture before cropping, in its pixels.
 * @param blur - The average around each value.
 */
export function paint(
  { data, width, height, channels }: Pixels & { data: Uint8ClampedArray },
  strength: number,
  edge: number,
  blur: Blur,
): void {
  const radius = Math.max(1, Math.round(edge * RADIUS));
  const count = width * height;
  const average = (value: (at: number) => number): Float32Array => {
    const plane = new Float32Array(count);
    for (let i = 0; i < count; i++) plane[i] = value(i * channels);
    return blur(plane, width, height, radius);
  };
  const light = (at: number) =>
    (data[at]! + 2 * data[at + 1]! + data[at + 2]!) / 4;
  const reds = average((at) => data[at]!);
  const greens = average((at) => data[at + 1]!);
  const blues = average((at) => data[at + 2]!);
  /** How much each square differs inside. */
  const unrest = average((at) => light(at) ** 2);
  for (let i = 0; i < count; i++) {
    unrest[i]! -= ((reds[i]! + 2 * greens[i]! + blues[i]!) / 4) ** 2;
  }

  for (let y = 0, i = 0; y < height; y++) {
    const above = Math.max(y - radius, 0) * width;
    const below = Math.min(y + radius, height - 1) * width;
    for (let x = 0; x < width; x++, i++) {
      const left = Math.max(x - radius, 0);
      const right = Math.min(x + radius, width - 1);
      let calmest = above + left;
      if (unrest[above + right]! < unrest[calmest]!) calmest = above + right;
      if (unrest[below + left]! < unrest[calmest]!) calmest = below + left;
      if (unrest[below + right]! < unrest[calmest]!) calmest = below + right;
      const at = i * channels;
      data[at]! += (reds[calmest]! - data[at]!) * strength;
      data[at + 1]! += (greens[calmest]! - data[at + 1]!) * strength;
      data[at + 2]! += (blues[calmest]! - data[at + 2]!) * strength;
    }
  }
}
