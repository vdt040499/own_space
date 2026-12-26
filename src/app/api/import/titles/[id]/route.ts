import { nothing } from "@/lib/import-schemas";
import { importDeps } from "@/server/import/deps";
import { draftState } from "@/server/import/drafts";
import { importRoute } from "@/server/import/route";

/** How far a draft is. */
export const GET = importRoute(nothing, ({ id }) =>
  draftState(id, importDeps()),
);
