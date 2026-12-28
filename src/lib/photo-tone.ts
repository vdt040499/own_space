import { isPlainTone, TONE_MAX, type Tone } from "./photo-edit";

/**
 * The colours of an edited photo. Plain arithmetic on pixels, so the preview in
 * the browser and the file made by the server look the same.
 */

/** Rows of pixels with three colours, and transparency when there are four. */
export type Pixels = {
  data: Uint8Array | Uint8ClampedArray;
  width: number;
  height: number;
  channels: number;
};

const LEVELS = 256;
const WHITE = LEVELS - 1;
/** How bright red, green and blue look. */
const [RED, GREEN, BLUE] = [0.2126, 0.7152, 0.0722];

/** What each slider does at its end. */
const CONTRAST_STRENGTH = 0.8;
const WARMTH_STRENGTH = 0.18;
const CLARITY_STRENGTH = 0.8;
const SHARPNESS_STRENGTH = 1.6;
/** Clarity compares each pixel with this part of the picture around it. */
const CLARITY_RADIUS = 0.02;

/** The new value of every level, before detail and saturation. */
function curve({ brightness, contrast }: Tone, gain: number): Float32Array {
  const gamma = 2 ** (-brightness / TONE_MAX);
  const slope = 1 + (contrast / TONE_MAX) * CONTRAST_STRENGTH;
  return Float32Array.from({ length: LEVELS }, (_, level) => {
    // A power keeps black and white where they are.
    const value = Math.min((level / WHITE) * gain, 1) ** gamma;
    return WHITE * Math.min(Math.max((value - 0.5) * slope + 0.5, 0), 1);
  });
}

/** The average of the square around each value, smaller at the edges. */
function blur(
  source: Float32Array,
  width: number,
  height: number,
  radius: number,
): Float32Array {
  const rows = new Float32Array(source.length);
  for (let y = 0; y < height; y++) {
    const row = y * width;
    let sum = 0;
    let count = 0;
    for (let x = 0; x < Math.min(radius, width); x++) {
      sum += source[row + x]!;
      count++;
    }
    for (let x = 0; x < width; x++) {
      if (x + radius < width) {
        sum += source[row + x + radius]!;
        count++;
      }
      if (x - radius > 0) {
        sum -= source[row + x - radius - 1]!;
        count--;
      }
      rows[row + x] = sum / count;
    }
  }
  // The same downwards, a whole row at a time: much faster than by column.
  const out = new Float32Array(source.length);
  const sums = new Float64Array(width);
  let count = 0;
  const add = (y: number, sign: 1 | -1) => {
    const row = y * width;
    for (let x = 0; x < width; x++) sums[x]! += sign * rows[row + x]!;
    count += sign;
  };
  for (let y = 0; y < Math.min(radius, height); y++) add(y, 1);
  for (let y = 0; y < height; y++) {
    if (y + radius < height) add(y + radius, 1);
    if (y - radius > 0) add(y - radius - 1, -1);
    const row = y * width;
    for (let x = 0; x < width; x++) out[row + x] = sums[x]! / count;
  }
  return out;
}

/** What to add to each pixel so that details stand out more. */
function detail(
  { data, width, height, channels }: Pixels,
  { clarity, sharpness }: Tone,
  { edge, scale }: ToneSize,
): Float32Array | null {
  if (clarity === 0 && sharpness === 0) return null;
  const light = new Float32Array(width * height);
  for (let i = 0, at = 0; i < light.length; i++, at += channels) {
    light[i] = RED * data[at]! + GREEN * data[at + 1]! + BLUE * data[at + 2]!;
  }
  const add = new Float32Array(light.length);
  if (clarity > 0) {
    const radius = Math.max(1, Math.round(edge * CLARITY_RADIUS));
    // Twice, or square edges would show around bright spots.
    const around = blur(
      blur(light, width, height, radius),
      width,
      height,
      radius,
    );
    const strength = (clarity / TONE_MAX) * CLARITY_STRENGTH;
    for (let i = 0; i < add.length; i++) {
      // Less in the darkest and brightest parts, which would lose detail.
      const middle = 1 - ((2 * light[i]!) / WHITE - 1) ** 2;
      add[i] = strength * middle * (light[i]! - around[i]!);
    }
  }
  if (sharpness > 0) {
    const around = blur(light, width, height, 1);
    const strength = (sharpness / TONE_MAX) * SHARPNESS_STRENGTH * scale;
    for (let i = 0; i < add.length; i++) {
      add[i]! += strength * (light[i]! - around[i]!);
    }
  }
  return add;
}

export type ToneSize = {
  /** Long edge of the whole picture before cropping, in these pixels. */
  edge: number;
  /** These pixels per saved pixel: below 1 for a small preview. */
  scale: number;
};

/** Changes the colours of `picture` in place. Transparency stays as it is. */
export function applyTone(picture: Pixels, tone: Tone, size: ToneSize): void {
  if (isPlainTone(tone)) return;
  const { data, channels } = picture;
  const warmth = (tone.warmth / TONE_MAX) * WARMTH_STRENGTH;
  const reds = curve(tone, 1 + warmth);
  const greens = curve(tone, 1);
  const blues = curve(tone, 1 - warmth);
  const saturation = 1 + tone.saturation / TONE_MAX;
  const add = detail(picture, tone, size);
  const store = (at: number, value: number) => {
    data[at] = value <= 0 ? 0 : value >= WHITE ? WHITE : Math.round(value);
  };
  for (let at = 0, i = 0; at < data.length; at += channels, i++) {
    const more = add ? add[i]! : 0;
    const red = reds[data[at]!]! + more;
    const green = greens[data[at + 1]!]! + more;
    const blue = blues[data[at + 2]!]! + more;
    const grey = RED * red + GREEN * green + BLUE * blue;
    store(at, grey + (red - grey) * saturation);
    store(at + 1, grey + (green - grey) * saturation);
    store(at + 2, grey + (blue - grey) * saturation);
  }
}
