import { z } from "zod";

/** Query of a signed development upload URL. */
export const devUploadQuery = z.object({
  key: z.string().min(1).max(1024),
  exp: z.coerce.number().int().positive(),
  sig: z.string().min(1).max(256),
});
