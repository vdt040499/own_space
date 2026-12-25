import { draftFinishInput } from "@/lib/import-schemas";
import { importDeps } from "@/server/import/deps";
import { finishDraft } from "@/server/import/drafts";
import { importRoute } from "@/server/import/route";

/** Everything is uploaded; the server goes on alone. */
export const POST = importRoute(draftFinishInput, ({ id, input }) =>
  finishDraft({ id, ...input }, importDeps()),
);
