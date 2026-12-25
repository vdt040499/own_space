import { draftInput } from "@/lib/import-schemas";
import { db } from "@/server/db/client";
import { createDraft } from "@/server/import/drafts";
import { importRoute } from "@/server/import/route";
import {
  REQUEST_LIMIT_MAX_KEYS,
  REQUEST_LIMITS,
} from "@/server/rate-limit/config";
import { createSlidingWindow } from "@/server/rate-limit/sliding-window";

/** New drafts per device, so that a stolen code cannot fill the storage. */
const drafts = createSlidingWindow({
  ...REQUEST_LIMITS.importDraft,
  maxKeys: REQUEST_LIMIT_MAX_KEYS,
});

/** Creates an owner-only draft, or finds the one sent before. */
export const POST = importRoute(draftInput, async ({ input, device }) => {
  if (drafts.count(device.id) >= drafts.max) {
    return { ok: false, error: "too_many" };
  }
  const result = await createDraft(input, db);
  if (!result.ok) return result;
  if (result.data.created) drafts.add(device.id);
  return { ok: true, data: { id: result.data.id } };
});
