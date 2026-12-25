import { draftUploadInput } from "@/lib/import-schemas";
import { importDeps } from "@/server/import/deps";
import { requestDraftUpload } from "@/server/import/drafts";
import { importRoute } from "@/server/import/route";

/** Signed addresses for the video, or for the next photos. */
export const POST = importRoute(draftUploadInput, ({ id, input }) =>
  requestDraftUpload({ id, ...input }, importDeps()),
);
