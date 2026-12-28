import { smoothSkin } from "./photo-beauty";
import { isPlainTone, TONE_MAX, type Tone } from "./photo-edit";
import { paint } from "./photo-paint";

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
/** Rosy takes out green, and adds a little red. */
const ROSY_GREEN = 0.12;
const ROSY_RED = 0.04;
const GLOW_STRENGTH = 0.55;
/** Fade lifts black this far, in levels. */
const FADE_LEVELS = 60;
const VIGNETTE_STRENGTH = 0.75;
const GRAIN_LEVELS = 34;
/** Grains along the long edge of the whole picture, whatever its size. */
const GRAINS = 1024;
/** Cinema: teal in the shadows and orange in the lights, in levels. */
const SHADOWS = [-64, 10, 50] as const;
const LIGHTS = [58, 8, -66] as const;
/** Sepia: how much of each colour a grey gets. */
const SEPIA = [1.1, 0.95, 0.74] as const;
const CLARITY_STRENGTH = 0.8;
const SHARPNESS_STRENGTH = 1.6;
/** Clarity and glow look at this part of the picture around each pixel. */
const AROUND_RADIUS = 0.02;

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

/** What the pixels around each one do to it. Empty when no slider needs it. */
type Surroundings = {
  /** Added to all three colours, so that details stand out more. */
  add: Float32Array | null;
  /** From 0 to 1: how far each colour goes towards white. */
  lift: Float32Array | null;
};

function surroundings(
  { data, width, height, channels }: Pixels,
  { clarity, sharpness, glow }: Tone,
  { edge, scale }: ToneSize,
): Surroundings {
  if (clarity === 0 && sharpness === 0 && glow === 0) {
    return { add: null, lift: null };
  }
  const light = new Float32Array(width * height);
  for (let i = 0, at = 0; i < light.length; i++, at += channels) {
    light[i] = RED * data[at]! + GREEN * data[at + 1]! + BLUE * data[at + 2]!;
  }
  const add =
    clarity > 0 || sharpness > 0 ? new Float32Array(light.length) : null;
  const lift = glow > 0 ? new Float32Array(light.length) : null;
  if (clarity > 0 || lift) {
    const radius = Math.max(1, Math.round(edge * AROUND_RADIUS));
    // Twice, or square edges would show around bright spots.
    const around = blur(
      blur(light, width, height, radius),
      width,
      height,
      radius,
    );
    if (add && clarity > 0) {
      const strength = (clarity / TONE_MAX) * CLARITY_STRENGTH;
      for (let i = 0; i < add.length; i++) {
        // Less in the darkest and brightest parts, which would lose detail.
        const middle = 1 - ((2 * light[i]!) / WHITE - 1) ** 2;
        add[i] = strength * middle * (light[i]! - around[i]!);
      }
    }
    if (lift) {
      const strength = (glow / TONE_MAX) * GLOW_STRENGTH;
      // Squared: bright places shine, dark ones stay dark.
      for (let i = 0; i < lift.length; i++) {
        lift[i] = strength * (around[i]! / WHITE) ** 2;
      }
    }
  }
  if (add && sharpness > 0) {
    const around = blur(light, width, height, 1);
    const strength = (sharpness / TONE_MAX) * SHARPNESS_STRENGTH * scale;
    for (let i = 0; i < add.length; i++) {
      add[i]! += strength * (light[i]! - around[i]!);
    }
  }
  return { add, lift };
}

export type ToneSize = {
  /** Long edge of the whole picture before cropping, in these pixels. */
  edge: number;
  /** These pixels per saved pixel: below 1 for a small preview. */
  scale: number;
};

/** From -1 to 1, always the same for one place, so a saved edit is the same. */
function noise(x: number, y: number): number {
  let hash = Math.imul(x, 374761393) + Math.imul(y, 668265263);
  hash = Math.imul(hash ^ (hash >>> 13), 1274126177);
  return ((hash ^ (hash >>> 16)) >>> 0) / 2 ** 31 - 1;
}

/** The film looks. After saturation, so they also colour black and white. */
function finish(
  { data, width, height, channels }: Pixels,
  tone: Tone,
  { edge }: ToneSize,
): void {
  const [fade, vignette, cinema, sepia, grain] = [
    tone.fade / TONE_MAX,
    (tone.vignette / TONE_MAX) * VIGNETTE_STRENGTH,
    tone.cinema / TONE_MAX,
    tone.sepia / TONE_MAX,
    (tone.grain / TONE_MAX) * GRAIN_LEVELS,
  ];
  if (fade + vignette + cinema + sepia + grain === 0) return;
  const black = fade * FADE_LEVELS;
  const range = 1 - black / WHITE;
  const grains = GRAINS / edge;
  for (let y = 0, at = 0; y < height; y++) {
    const down = (2 * (y + 0.5)) / height - 1;
    const grainY = Math.floor(y * grains);
    for (let x = 0; x < width; x++, at += channels) {
      let red = data[at]!;
      let green = data[at + 1]!;
      let blue = data[at + 2]!;
      const grey = RED * red + GREEN * green + BLUE * blue;
      if (sepia > 0) {
        red += (grey * SEPIA[0] - red) * sepia;
        green += (grey * SEPIA[1] - green) * sepia;
        blue += (grey * SEPIA[2] - blue) * sepia;
      }
      const light = grey / WHITE;
      if (cinema > 0) {
        // Nothing at pure black and white, which should stay clean.
        const shadow = cinema * (1 - light) * Math.min(1, 4 * light);
        const bright = cinema * light * Math.min(1, 4 * (1 - light));
        red += SHADOWS[0] * shadow + LIGHTS[0] * bright;
        green += SHADOWS[1] * shadow + LIGHTS[1] * bright;
        blue += SHADOWS[2] * shadow + LIGHTS[2] * bright;
      }
      let more = black;
      let times = range;
      if (vignette > 0) {
        const across = (2 * (x + 0.5)) / width - 1;
        // 0 in the middle, 1 in the corners.
        const away = (across * across + down * down) / 2;
        times *= 1 - vignette * away * away * (3 - 2 * away);
      }
      if (grain > 0) {
        // Most in the middle tones, as on film.
        const seen = 0.35 + 2.6 * light * (1 - light);
        more += grain * seen * noise(Math.floor(x * grains), grainY);
      }
      data[at] = red * times + more;
      data[at + 1] = green * times + more;
      data[at + 2] = blue * times + more;
    }
  }
}

/** Changes the colours of `picture` in place. Transparency stays as it is. */
export function applyTone(picture: Pixels, tone: Tone, size: ToneSize): void {
  if (isPlainTone(tone)) return;
  const { channels } = picture;
  // The same memory, but it rounds and keeps to 0 to 255 by itself.
  const { buffer, byteOffset, length } = picture.data;
  const data = new Uint8ClampedArray(buffer, byteOffset, length);
  // First, so clarity and sharpness do not bring out what this takes away.
  const pixels = { ...picture, data };
  if (tone.smoothness > 0) {
    smoothSkin(pixels, tone.smoothness / TONE_MAX, size.edge, blur);
  }
  if (tone.paint > 0) paint(pixels, tone.paint / TONE_MAX, size.edge, blur);
  const warmth = (tone.warmth / TONE_MAX) * WARMTH_STRENGTH;
  const rosy = tone.rosy / TONE_MAX;
  const reds = curve(tone, 1 + warmth + rosy * ROSY_RED);
  const greens = curve(tone, 1 - rosy * ROSY_GREEN);
  const blues = curve(tone, 1 - warmth);
  const saturation = 1 + tone.saturation / TONE_MAX;
  const { add, lift } = surroundings(picture, tone, size);
  for (let at = 0, i = 0; at < data.length; at += channels, i++) {
    const more = add ? add[i]! : 0;
    const up = lift ? lift[i]! : 0;
    let red = reds[data[at]!]! + more;
    let green = greens[data[at + 1]!]! + more;
    let blue = blues[data[at + 2]!]! + more;
    red += (WHITE - red) * up;
    green += (WHITE - green) * up;
    blue += (WHITE - blue) * up;
    const grey = RED * red + GREEN * green + BLUE * blue;
    data[at] = grey + (red - grey) * saturation;
    data[at + 1] = grey + (green - grey) * saturation;
    data[at + 2] = grey + (blue - grey) * saturation;
  }
  finish(pixels, tone, size);
}
