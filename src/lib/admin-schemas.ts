import { z } from "./zod";
import {
  MAX_PAGES_PER_CHAPTER,
  MAX_PHOTOS_PER_ALBUM,
  MAX_UPLOAD_BYTES,
  MAX_UPLOADS_PER_REQUEST,
} from "./image-limits";
import { slug } from "./catalog-schemas";
import { photoEditSchema } from "./photo-edit";
import { CHAPTER_NUMBER_MAX } from "./chapter-limits";
import { TITLE_TYPES } from "./title-type";

const NAME_MAX_LENGTH = 200;
const GENRE_NAME_MAX_LENGTH = 50;
const DESCRIPTION_MAX_LENGTH = 2000;
/** Long enough to name everyone whose work is in a merged video. */
export const RIGHTS_NOTE_MAX_LENGTH = 2000;
const FILE_NAME_MAX_LENGTH = 255;
const KEY_MAX_LENGTH = 1024;

/** A form sends "" for an empty field; treat it as not set. */
const blankAsUndefined = (value: unknown) =>
  typeof value === "string" && value.trim() === "" ? undefined : value;

/** A form sends one value as a string and several as an array. */
const asList = (value: unknown) =>
  value === undefined || value === ""
    ? []
    : Array.isArray(value)
      ? value
      : [value];

/** "true" and "false" from a form field. */
const asBoolean = (value: unknown) =>
  value === "true" ? true : value === "false" ? false : value;

export const idInput = z.object({ id: z.string().min(1) });

export const genreInput = z.object({
  name: z.string().trim().min(1).max(GENRE_NAME_MAX_LENGTH),
});
export const renameGenreInput = genreInput.extend({ id: z.string().min(1) });
export type GenreInput = z.output<typeof genreInput>;

/** A name for one of the owner's apps, such as "MacBook". */
export const deviceInput = genreInput;
export type DeviceInput = z.output<typeof deviceInput>;

export const AGE_RATINGS = ["ALL", "AGE_13", "AGE_16", "AGE_18"] as const;

export const titleInput = z.object({
  type: z.enum(TITLE_TYPES),
  name: z.string().trim().min(1).max(NAME_MAX_LENGTH),
  slug: z.preprocess(blankAsUndefined, slug.optional()),
  description: z.string().trim().max(DESCRIPTION_MAX_LENGTH).default(""),
  genreSlugs: z.preprocess(asList, z.array(slug)),
  categorySlug: z.preprocess(blankAsUndefined, slug.optional()),
  ageRating: z.preprocess(blankAsUndefined, z.enum(AGE_RATINGS).optional()),
  rightsNote: z.preprocess(
    blankAsUndefined,
    z.string().trim().max(RIGHTS_NOTE_MAX_LENGTH).optional(),
  ),
});
export type TitleInput = z.output<typeof titleInput>;

export const updateTitleInput = titleInput.extend({ id: z.string().min(1) });

export const publishInput = z.object({
  id: z.string().min(1),
  published: z.preprocess(asBoolean, z.boolean()),
});

/** What the browser says about a file before it uploads (checked again later). */
export const uploadFileInfo = z.object({
  name: z.string().min(1).max(FILE_NAME_MAX_LENGTH),
  size: z.int().min(1).max(MAX_UPLOAD_BYTES),
  type: z.enum(["image/jpeg", "image/png", "image/webp"]),
});
export type UploadFileInfo = z.output<typeof uploadFileInfo>;

export const coverUploadInput = z.object({
  titleId: z.string().min(1),
  file: uploadFileInfo,
});

const fraction = z.number().min(0).max(1);
/** Smaller than any zoom allows, but never nothing. */
const partSize = z.number().min(0.001).max(1);

export const coverProcessInput = z.object({
  titleId: z.string().min(1),
  key: z.string().min(1).max(KEY_MAX_LENGTH),
  /** The part to keep, as fractions of the upright picture. */
  crop: z.object({
    left: fraction,
    top: fraction,
    width: partSize,
    height: partSize,
  }),
  /** A still or frame of the title's own video, not a file the admin chose. */
  fromVideo: z.boolean(),
});

/** 1 to `max` different storage keys or ids. */
const distinctStrings = (max: number) =>
  z
    .array(z.string().min(1).max(KEY_MAX_LENGTH))
    .min(1)
    .max(max)
    .refine(
      (values) => new Set(values).size === values.length,
      "must be unique",
    );

/** A chapter number: positive, at most 99999.99, up to 2 decimals (Decimal(7,2)). */
const CHAPTER_NUMBER_SCALE = 100;
const chapterNumber = z.preprocess(
  (value) =>
    typeof value === "string" && value.trim() !== "" ? Number(value) : value,
  z
    .number()
    .positive()
    .max(CHAPTER_NUMBER_MAX)
    .refine(
      (n) => Number.isInteger(Math.round(n * CHAPTER_NUMBER_SCALE * 1e6) / 1e6),
      "at most 2 decimals",
    ),
);

export const chapterInput = z.object({
  titleId: z.string().min(1),
  number: chapterNumber,
  name: z.preprocess(
    blankAsUndefined,
    z.string().trim().max(NAME_MAX_LENGTH).optional(),
  ),
});
export type ChapterInput = z.output<typeof chapterInput>;

export const updateChapterInput = chapterInput
  .omit({ titleId: true })
  .extend({ id: z.string().min(1) });

export const pageUploadRequest = z.object({
  chapterId: z.string().min(1),
  files: z.array(uploadFileInfo).min(1).max(MAX_UPLOADS_PER_REQUEST),
});
export type PageUploadRequest = z.output<typeof pageUploadRequest>;

export const processInput = z.object({
  chapterId: z.string().min(1),
  keys: distinctStrings(MAX_PAGES_PER_CHAPTER),
});
export type ProcessInput = z.output<typeof processInput>;

export const photoUploadRequest = z.object({
  titleId: z.string().min(1),
  files: z.array(uploadFileInfo).min(1).max(MAX_UPLOADS_PER_REQUEST),
});
export type PhotoUploadRequest = z.output<typeof photoUploadRequest>;

export const addPhotosInput = z.object({
  titleId: z.string().min(1),
  keys: distinctStrings(MAX_UPLOADS_PER_REQUEST),
});
export type AddPhotosInput = z.output<typeof addPhotosInput>;

export const reorderPhotosInput = z.object({
  titleId: z.string().min(1),
  /** Photo ids in their new order. */
  ids: distinctStrings(MAX_PHOTOS_PER_ALBUM),
});
export type ReorderPhotosInput = z.output<typeof reorderPhotosInput>;

export const movePhotoInput = z.object({
  id: z.string().min(1),
  /** The album the photo goes to. */
  titleId: z.string().min(1),
});
export type MovePhotoInput = z.output<typeof movePhotoInput>;

export const editPhotoInput = z.object({
  id: z.string().min(1),
  edit: photoEditSchema,
});
export type EditPhotoInput = z.output<typeof editPhotoInput>;
