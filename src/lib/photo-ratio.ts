/**
 * Width divided by height, as Tailwind classes that set `--ratio`. The project
 * has no inline styles, so a photo uses the nearest entry instead of its exact
 * ratio. Written out in full because Tailwind only finds classes it can read.
 * Camera and phone ratios are exact; the others fill the gaps between them.
 */
const RATIO_CLASSES = [
  "[--ratio:0.4286]", // 9:21, the narrowest
  "[--ratio:0.445]",
  "[--ratio:0.4615]", // 9:19.5
  "[--ratio:0.48]",
  "[--ratio:0.5]",
  "[--ratio:0.53]",
  "[--ratio:0.5625]", // 9:16
  "[--ratio:0.6]",
  "[--ratio:0.625]",
  "[--ratio:0.6667]", // 2:3
  "[--ratio:0.7143]", // 5:7
  "[--ratio:0.75]", // 3:4
  "[--ratio:0.8]", // 4:5
  "[--ratio:0.85]",
  "[--ratio:0.9]",
  "[--ratio:0.95]",
  "[--ratio:1]",
  "[--ratio:1.0526]",
  "[--ratio:1.1111]",
  "[--ratio:1.1765]",
  "[--ratio:1.25]", // 5:4
  "[--ratio:1.3333]", // 4:3
  "[--ratio:1.4]", // 7:5
  "[--ratio:1.5]", // 3:2
  "[--ratio:1.6]",
  "[--ratio:1.6667]",
  "[--ratio:1.7778]", // 16:9
  "[--ratio:1.8868]",
  "[--ratio:2]",
  "[--ratio:2.0833]",
  "[--ratio:2.1667]", // 19.5:9
  "[--ratio:2.2472]",
  "[--ratio:2.3333]", // 21:9
  "[--ratio:2.5]",
  "[--ratio:2.65]",
  "[--ratio:2.82]",
  "[--ratio:3]", // the widest
] as const;

/** Every ratio a photo can have in the grid, ascending. */
export const PHOTO_RATIOS: readonly { ratio: number; className: string }[] =
  RATIO_CLASSES.map((className) => ({
    className,
    ratio: Number(className.slice("[--ratio:".length, -1)),
  }));

/**
 * The class that sets `--ratio` for a photo of this size. "Nearest" compares
 * by proportion, so a portrait photo is matched as closely as a landscape one.
 */
export function photoRatioClass(width: number, height: number): string {
  const wanted = Math.log(width / height);
  const distance = (ratio: number) => Math.abs(Math.log(ratio) - wanted);
  return PHOTO_RATIOS.reduce((best, next) =>
    distance(next.ratio) < distance(best.ratio) ? next : best,
  ).className;
}
