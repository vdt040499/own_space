import { z } from "zod";

/** The id of a photo in a download address. */
export const photoIdInput = z.string().regex(/^[a-z0-9]{1,64}$/i);
