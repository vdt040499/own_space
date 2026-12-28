import sharp, { type Sharp } from "sharp";
import { straightenScale, type PhotoEdit } from "@/lib/photo-edit";
import { applyTone } from "@/lib/photo-tone";
import {
  encodePhoto,
  openUpright,
  toImageError,
  toRegion,
  type PhotoFiles,
  type RawImage,
} from "./convert";

const QUARTER_TURN = 90;
const EMPTY = { r: 0, g: 0, b: 0, alpha: 0 };

const read = (image: Sharp): Promise<RawImage> =>
  image.raw().toBuffer({ resolveWithObject: true });
const from = ({ data, info }: RawImage) =>
  sharp(data, {
    raw: { width: info.width, height: info.height, channels: info.channels },
  });

/** Turns the picture a few degrees and cuts off the empty corners. */
async function straighten(image: RawImage, angle: number): Promise<RawImage> {
  if (angle === 0) return image;
  const radians = (angle * Math.PI) / 180;
  const [sin, cos] = [Math.sin(radians), Math.cos(radians)];
  const turned = await read(
    from(image).affine([cos, -sin, sin, cos], {
      background: EMPTY,
      interpolator: sharp.interpolators.bicubic,
    }),
  );
  const { width, height } = image.info;
  const scale = straightenScale(width / height, angle);
  // One pixel less on each side: the outermost ones are mixed with nothing.
  const kept = (size: number) => Math.max(1, Math.floor(size * scale) - 2);
  const [w, h] = [kept(width), kept(height)];
  return read(
    from(turned).extract({
      left: Math.floor((turned.info.width - w) / 2),
      top: Math.floor((turned.info.height - h) / 2),
      width: w,
      height: h,
    }),
  );
}

/**
 * Applies an edit to the unedited photo and makes its two files, in the order
 * `photo-edit.ts` describes: mirror, turn, straighten, crop, colours. Each step
 * is read back before the next, because sharp has its own order within one.
 *
 * @throws {ImageError} When the file cannot be read.
 */
export async function renderEdit(
  input: Buffer,
  edit: PhotoEdit,
): Promise<PhotoFiles> {
  try {
    const opened = openUpright(input).toColourspace("srgb");
    let image = await read(opened);
    const edge = Math.max(image.info.width, image.info.height);
    if (edit.mirrored) image = await read(from(image).flop());
    if (edit.turns > 0) {
      image = await read(from(image).rotate(edit.turns * QUARTER_TURN));
    }
    image = await straighten(image, edit.angle);
    image = await read(from(image).extract(toRegion(edit.crop, image.info)));
    applyTone({ data: image.data, ...image.info }, edit.tone, {
      edge,
      scale: 1,
    });
    return await encodePhoto(image);
  } catch (error) {
    throw toImageError(error);
  }
}
