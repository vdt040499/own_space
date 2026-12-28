import type { Crop } from "./cover-crop";
import { z } from "./zod";

/**
 * How an album photo is edited: settings only, never pixels. They always start
 * from the unedited picture and are applied in this order: mirror, turn,
 * straighten, crop, colours. The browser's preview and the server follow it.
 */

/** Furthest the straighten slider goes to either side, in degrees. */
export const MAX_ANGLE = 15;
/** Furthest a colour slider goes to either side of zero. */
export const TONE_MAX = 100;
/** The smallest side of a crop, as a fraction of the picture. */
export const MIN_CROP = 0.05;
/** Room for rounding when a crop touches the right or bottom edge. */
const EDGE_TOLERANCE = 1e-6;

const signed = z.int().min(-TONE_MAX).max(TONE_MAX);
const positive = z.int().min(0).max(TONE_MAX);
const start = z.number().min(0).max(1);
const size = z
  .number()
  .min(MIN_CROP - EDGE_TOLERANCE)
  .max(1);

const toneSchema = z.object({
  brightness: signed,
  contrast: signed,
  saturation: signed,
  warmth: signed,
  clarity: positive,
  sharpness: positive,
  // Added later: an edit saved before them has none.
  rosy: signed.default(0),
  smoothness: positive.default(0),
  glow: positive.default(0),
  fade: positive.default(0),
  vignette: positive.default(0),
  cinema: positive.default(0),
  sepia: positive.default(0),
  grain: positive.default(0),
  paint: positive.default(0),
});
export type Tone = z.output<typeof toneSchema>;
export type ToneName = keyof Tone;

export const photoEditSchema = z.object({
  mirrored: z.boolean(),
  /** Quarter turns to the right, after mirroring. */
  turns: z.int().min(0).max(3),
  /** Degrees to the right that straighten the picture. */
  angle: z.number().min(-MAX_ANGLE).max(MAX_ANGLE),
  /** The part to keep of the picture that comes out of the steps above. */
  crop: z
    .object({ left: start, top: start, width: size, height: size })
    .refine(
      ({ left, top, width, height }) =>
        left + width <= 1 + EDGE_TOLERANCE &&
        top + height <= 1 + EDGE_TOLERANCE,
      "outside the picture",
    ),
  tone: toneSchema,
});
export type PhotoEdit = z.output<typeof photoEditSchema>;

const WHOLE: Crop = { left: 0, top: 0, width: 1, height: 1 };
const PLAIN: Tone = {
  brightness: 0,
  contrast: 0,
  saturation: 0,
  warmth: 0,
  clarity: 0,
  sharpness: 0,
  rosy: 0,
  smoothness: 0,
  glow: 0,
  fade: 0,
  vignette: 0,
  cinema: 0,
  sepia: 0,
  grain: 0,
  paint: 0,
};

export const NO_EDIT: PhotoEdit = {
  mirrored: false,
  turns: 0,
  angle: 0,
  crop: WHOLE,
  tone: PLAIN,
};

type ToneSlider = { name: ToneName; min: number };
const oneWay = (name: ToneName): ToneSlider => ({ name, min: 0 });
const bothWays = (name: ToneName): ToneSlider => ({ name, min: -TONE_MAX });

/** The sliders in the order they are shown, and how far left they go. */
export const TONE_GROUPS = {
  beauty: [oneWay("smoothness"), oneWay("glow")],
  light: [
    bothWays("brightness"),
    bothWays("contrast"),
    oneWay("fade"),
    oneWay("vignette"),
  ],
  colour: [
    bothWays("saturation"),
    bothWays("warmth"),
    bothWays("rosy"),
    oneWay("cinema"),
    oneWay("sepia"),
  ],
  detail: [
    oneWay("clarity"),
    oneWay("sharpness"),
    oneWay("grain"),
    oneWay("paint"),
  ],
} as const satisfies Record<string, readonly ToneSlider[]>;
const TONE_SLIDERS: readonly ToneSlider[] = Object.values(TONE_GROUPS).flat();

/** A filter is nothing but values for the sliders. */
export const FILTERS = {
  none: PLAIN,
  // For people: smoother skin, more light.
  natural: {
    ...PLAIN,
    smoothness: 45,
    glow: 8,
    brightness: 16,
    contrast: 8,
    saturation: 5,
    rosy: 5,
  },
  smooth: {
    ...PLAIN,
    smoothness: 90,
    glow: 8,
    brightness: 20,
    contrast: 10,
    saturation: 5,
  },
  milky: {
    ...PLAIN,
    smoothness: 70,
    glow: 18,
    brightness: 48,
    contrast: 14,
    saturation: -2,
    warmth: -8,
    rosy: 12,
  },
  rosy: {
    ...PLAIN,
    smoothness: 65,
    glow: 12,
    brightness: 32,
    contrast: 10,
    saturation: 8,
    rosy: 40,
  },
  peach: {
    ...PLAIN,
    smoothness: 65,
    glow: 12,
    brightness: 28,
    contrast: 10,
    saturation: 10,
    warmth: 22,
    rosy: 18,
  },
  dreamy: {
    ...PLAIN,
    smoothness: 60,
    glow: 50,
    brightness: 10,
    contrast: 22,
    saturation: 18,
    rosy: 10,
  },
  // Everyday photos.
  clear: { ...PLAIN, contrast: 12, saturation: 6, clarity: 55, sharpness: 45 },
  fresh: {
    ...PLAIN,
    brightness: 14,
    contrast: 6,
    saturation: 16,
    warmth: -10,
    rosy: -6,
    clarity: 15,
  },
  daylight: {
    ...PLAIN,
    brightness: 18,
    contrast: 8,
    saturation: 10,
    warmth: 10,
    clarity: 10,
  },
  vivid: { ...PLAIN, contrast: 18, saturation: 40, clarity: 20 },
  warm: { ...PLAIN, brightness: 6, saturation: 10, warmth: 45 },
  cool: { ...PLAIN, contrast: 8, saturation: -5, warmth: -40 },
  soft: {
    ...PLAIN,
    brightness: 26,
    contrast: -14,
    saturation: -20,
    warmth: 15,
  },
  // Like a film or a film camera.
  cinema: {
    ...PLAIN,
    cinema: 48,
    contrast: 16,
    saturation: -6,
    fade: 10,
    vignette: 25,
  },
  golden: {
    ...PLAIN,
    brightness: 10,
    warmth: 26,
    rosy: 8,
    cinema: 13,
    fade: 18,
    glow: 12,
    grain: 18,
  },
  analog: {
    ...PLAIN,
    brightness: 8,
    rosy: -14,
    warmth: -6,
    saturation: -6,
    fade: 24,
    grain: 28,
  },
  faded: {
    ...PLAIN,
    contrast: -12,
    saturation: -24,
    warmth: 8,
    fade: 60,
    grain: 24,
  },
  night: {
    ...PLAIN,
    contrast: 24,
    saturation: 12,
    warmth: -24,
    cinema: 25,
    glow: 18,
    vignette: 40,
  },
  // Like an old photo.
  retro: {
    ...PLAIN,
    contrast: 6,
    saturation: -14,
    warmth: 18,
    sepia: 28,
    fade: 34,
    vignette: 32,
    grain: 30,
  },
  sepia: {
    ...PLAIN,
    contrast: 10,
    sepia: 100,
    fade: 14,
    vignette: 30,
    grain: 18,
  },
  mono: { ...PLAIN, contrast: 20, saturation: -TONE_MAX, clarity: 15 },
  silver: {
    ...PLAIN,
    brightness: 20,
    contrast: 10,
    saturation: -TONE_MAX,
    fade: 24,
    grain: 20,
  },
  noir: {
    ...PLAIN,
    contrast: 48,
    saturation: -TONE_MAX,
    clarity: 25,
    vignette: 50,
    grain: 34,
  },
  // Not meant to look real.
  painting: {
    ...PLAIN,
    brightness: 6,
    contrast: 12,
    saturation: 30,
    paint: 100,
  },
  pop: { ...PLAIN, contrast: 36, saturation: 80, clarity: 20 },
  duotone: { ...PLAIN, contrast: 22, saturation: -TONE_MAX, cinema: 100 },
  fantasy: {
    ...PLAIN,
    brightness: 8,
    contrast: 10,
    saturation: 25,
    warmth: -34,
    rosy: 60,
    glow: 40,
  },
} as const satisfies Record<string, Tone>;
export type FilterName = keyof typeof FILTERS;
export const FILTER_NAMES = Object.keys(FILTERS) as FilterName[];

/** The filters in the order they are shown. "none" comes first in each group. */
export const FILTER_GROUPS = {
  beauty: ["natural", "smooth", "milky", "rosy", "peach", "dreamy"],
  colours: ["clear", "fresh", "daylight", "vivid", "warm", "cool", "soft"],
  film: ["cinema", "golden", "analog", "faded", "night"],
  classic: ["retro", "sepia", "mono", "silver", "noir"],
  artistic: ["painting", "pop", "duotone", "fantasy"],
} as const satisfies Record<string, readonly FilterName[]>;
export type FilterGroup = keyof typeof FILTER_GROUPS;
export const FILTER_GROUP_NAMES = Object.keys(FILTER_GROUPS) as FilterGroup[];

/** The group a filter is in, or the first one for "none". */
export const groupOf = (name: FilterName): FilterGroup =>
  FILTER_GROUP_NAMES.find((group) =>
    (FILTER_GROUPS[group] as readonly FilterName[]).includes(name),
  ) ?? FILTER_GROUP_NAMES[0]!;

/** The least and the full strength of a filter, in percent. */
export const FILTER_STRENGTH = { min: 10, max: 100 } as const;
export type ChosenFilter = { name: FilterName; strength: number };

/** The slider values of a filter at this strength. */
export function filterTone({ name, strength }: ChosenFilter): Tone {
  if (strength === FILTER_STRENGTH.max) return FILTERS[name];
  const tone: Tone = { ...FILTERS[name] };
  for (const { name: slider } of TONE_SLIDERS) {
    // "+ 0" because a rounded -0 is not the same as 0.
    tone[slider] =
      Math.round((tone[slider] * strength) / FILTER_STRENGTH.max) + 0;
  }
  return tone;
}

const sameTone = (a: Tone, b: Tone) =>
  TONE_SLIDERS.every(({ name }) => a[name] === b[name]);

/** The filter and strength that give these slider values, if any. */
export function filterOf(tone: Tone): ChosenFilter | null {
  const { min, max } = FILTER_STRENGTH;
  for (let strength: number = max; strength >= min; strength--) {
    const name = FILTER_NAMES.find((name) =>
      sameTone(filterTone({ name, strength }), tone),
    );
    if (name) return { name, strength };
  }
  return null;
}

export const isPlainTone = (tone: Tone): boolean => sameTone(tone, PLAIN);

export function isSameEdit(a: PhotoEdit, b: PhotoEdit): boolean {
  return (
    a.mirrored === b.mirrored &&
    a.turns === b.turns &&
    a.angle === b.angle &&
    a.crop.left === b.crop.left &&
    a.crop.top === b.crop.top &&
    a.crop.width === b.crop.width &&
    a.crop.height === b.crop.height &&
    sameTone(a.tone, b.tone)
  );
}

/** True when the settings leave the picture as it is. */
export const isUnedited = (edit: PhotoEdit): boolean =>
  isSameEdit(edit, NO_EDIT);

/** Reads saved settings. Anything unreadable counts as not edited. */
export const parsePhotoEdit = (saved: unknown): PhotoEdit | null =>
  photoEditSchema.safeParse(saved).data ?? null;

const between = (value: number, min: number, max: number) =>
  Math.min(Math.max(value, min), max);

/** Takes rounding errors off a crop, so it never reaches outside. */
function inside({ left, top, width, height }: Crop): Crop {
  const w = between(width, MIN_CROP, 1);
  const h = between(height, MIN_CROP, 1);
  return {
    left: between(left, 0, 1 - w),
    top: between(top, 0, 1 - h),
    width: w,
    height: h,
  };
}

/** Turns what is on screen by 90 degrees. The same part stays selected. */
export function turn(edit: PhotoEdit, to: "left" | "right"): PhotoEdit {
  const { left, top, width, height } = edit.crop;
  return {
    ...edit,
    turns: (edit.turns + (to === "right" ? 1 : 3)) % 4,
    crop: inside({
      left: to === "right" ? 1 - top - height : top,
      top: to === "right" ? left : 1 - left - width,
      width: height,
      height: width,
    }),
  };
}

/**
 * Swaps left and right of what is on screen. Mirroring comes first in an edit,
 * so the turns and the angle that follow it go the other way.
 */
export function mirror(edit: PhotoEdit): PhotoEdit {
  const { crop } = edit;
  return {
    ...edit,
    mirrored: !edit.mirrored,
    turns: (4 - edit.turns) % 4,
    angle: edit.angle === 0 ? 0 : -edit.angle,
    crop: inside({ ...crop, left: 1 - crop.left - crop.width }),
  };
}

/**
 * How much of a turned picture stays when it is straightened: the largest
 * upright rectangle of the picture's own shape without empty corners.
 *
 * @param shape - Width divided by height.
 * @returns A factor for both sides, from 0 to 1.
 */
export function straightenScale(shape: number, angle: number): number {
  const radians = (Math.abs(angle) * Math.PI) / 180;
  const [sin, cos] = [Math.sin(radians), Math.cos(radians)];
  return Math.min(shape / (shape * cos + sin), 1 / (shape * sin + cos));
}

/** @param by - How far to move, in widths and heights of the picture. */
export const moveCrop = (
  crop: Crop,
  [right, down]: readonly [number, number],
): Crop => inside({ ...crop, left: crop.left + right, top: crop.top + down });

/** A corner or side: -1 is left or top, 1 is right or bottom, 0 neither. */
export type Handle = readonly [x: -1 | 0 | 1, y: -1 | 0 | 1];

/** One direction of a resize: the fixed end, the new size and the most room. */
function stretch(from: number, size: number, side: -1 | 0 | 1, by: number) {
  const fixed = side === -1 ? from + size : from;
  const room = side === 0 ? size : side === 1 ? 1 - fixed : fixed;
  return { fixed, room, size: between(size + side * by, MIN_CROP, room) };
}

/**
 * Drags a corner or a side of the crop. The opposite one stays where it is.
 *
 * @param by - How far the handle moved, in widths and heights of the picture.
 * @param shape - Keep this crop width divided by crop height, both as fractions
 *   of the picture. Works for corners only.
 */
export function resizeCrop(
  crop: Crop,
  [x, y]: Handle,
  [right, down]: readonly [number, number],
  shape: number | null = null,
): Crop {
  const across = stretch(crop.left, crop.width, x, right);
  const along = stretch(crop.top, crop.height, y, down);
  let { size: width } = across;
  let { size: height } = along;
  if (shape !== null) {
    width = Math.max(width, height * shape, MIN_CROP, MIN_CROP * shape);
    width = Math.min(width, across.room, along.room * shape);
    height = width / shape;
  }
  return inside({
    left: x === -1 ? across.fixed - width : across.fixed,
    top: y === -1 ? along.fixed - height : along.fixed,
    width,
    height,
  });
}

/** The largest crop of this shape, as near to the old middle as it fits. */
export function fitCrop(crop: Crop, shape: number): Crop {
  const width = Math.min(1, shape);
  const height = Math.min(1, 1 / shape);
  return inside({
    left: crop.left + (crop.width - width) / 2,
    top: crop.top + (crop.height - height) / 2,
    width,
    height,
  });
}
