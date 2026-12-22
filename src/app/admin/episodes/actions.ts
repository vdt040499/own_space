"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  episodeInput,
  idInput,
  publishInput,
  updateEpisodeInput,
} from "@/lib/admin-schemas";
import { routes } from "@/lib/routes";
import { adminAction } from "@/server/admin/action";
import {
  createEpisode,
  deleteEpisode,
  prepareEpisodeUpload,
  setEpisodePublished,
  updateEpisode,
} from "@/server/admin/episodes";
import { db } from "@/server/db/client";
import { syncEpisode } from "@/server/jobs/episode-sync";
import { getVideoService, VideoError } from "@/server/video";

/** The episode page and the "needs attention" list both show the status. */
function refreshEpisode(id: string): void {
  revalidatePath(routes.admin.episode(id));
  revalidatePath(routes.admin.home);
}

export const createEpisodeAction = adminAction(episodeInput, async (input) => {
  const result = await createEpisode(input, db);
  if (!result.ok) return result;
  revalidatePath(routes.admin.title(input.titleId));
  redirect(routes.admin.episode(result.data.id));
});

export const updateEpisodeAction = adminAction(
  updateEpisodeInput,
  async (input) => {
    const result = await updateEpisode(input, db);
    if (result.ok) refreshEpisode(input.id);
    return result;
  },
);

export const deleteEpisodeAction = adminAction(idInput, async ({ id }) => {
  const result = await deleteEpisode(id, db, getVideoService());
  if (!result.ok) return result;
  revalidatePath(routes.admin.home);
  redirect(routes.admin.title(result.data.titleId));
});

export const setEpisodePublishedAction = adminAction(
  publishInput,
  async (input) => {
    const result = await setEpisodePublished(input, db);
    if (result.ok) refreshEpisode(input.id);
    return result;
  },
);

/** Signed upload headers for the browser. The provider's key stays here. */
export const prepareEpisodeUploadAction = adminAction(idInput, async ({ id }) =>
  prepareEpisodeUpload(id, db, getVideoService()),
);

export const refreshEpisodeAction = adminAction(idInput, async ({ id }) => {
  try {
    await syncEpisode(id, { db, video: getVideoService() });
  } catch (error) {
    if (error instanceof VideoError) return { ok: false, error: "storage" };
    throw error;
  }
  refreshEpisode(id);
  return { ok: true, data: null };
});
