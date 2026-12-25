import {
  AGE_RATINGS,
  RIGHTS_NOTE_MAX_LENGTH,
  titleInput,
  uploadFileInfo,
} from "./admin-schemas";
import { MAX_PAGES_PER_CHAPTER, MAX_UPLOADS_PER_REQUEST } from "./image-limits";
import { z } from "./zod";

const KEY_MAX_LENGTH = 1024;

/** For requests that carry nothing but their address. */
export const nothing = z.object({});

/**
 * A draft from the owner's app. Unlike in the admin form, the rights note and
 * the age rating are not optional: whoever sends it knows them.
 */
export const draftInput = titleInput
  .pick({
    name: true,
    description: true,
    genreSlugs: true,
    categorySlug: true,
  })
  .extend({
    /** Made up by the app. Sending the same one again finds the first draft. */
    importId: z.uuid(),
    /**
     * Photos come as a comic with one chapter. Not ALBUM: taking
     * the owner-only mark off does not move an album's photos.
     */
    type: z.enum(["COMIC", "VIDEO"]),
    ageRating: z.enum(AGE_RATINGS),
    rightsNote: z.string().trim().min(1).max(RIGHTS_NOTE_MAX_LENGTH),
  });
export type DraftInput = z.output<typeof draftInput>;

/** The photos an album needs addresses for. A video sends none. */
export const draftUploadInput = z.object({
  files: z.array(uploadFileInfo).max(MAX_UPLOADS_PER_REQUEST).default([]),
});
export type DraftUploadInput = z.output<typeof draftUploadInput>;

/** An album's uploaded photos in order. A video sends none. */
export const draftFinishInput = z.object({
  keys: z
    .array(z.string().min(1).max(KEY_MAX_LENGTH))
    .max(MAX_PAGES_PER_CHAPTER)
    .default([]),
});
export type DraftFinishInput = z.output<typeof draftFinishInput>;
