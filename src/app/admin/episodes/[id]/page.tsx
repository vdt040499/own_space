import Link from "next/link";
import { notFound } from "next/navigation";
import { ContentActions } from "@/components/admin/content-actions";
import { EpisodeStatus } from "@/components/admin/episode-status";
import { EpisodeUploader } from "@/components/admin/episode-uploader";
import { NumberedForm } from "@/components/admin/numbered-form";
import { StatusBadge } from "@/components/admin/status-badge";
import { VideoPlayer } from "@/components/video-player";
import { routes } from "@/lib/routes";
import { parseVideoError } from "@/lib/video-error";
import { messages } from "@/messages/vi";
import { getAdminEpisode } from "@/server/admin/episodes";
import { requireAdmin } from "@/server/auth/require";
import { db } from "@/server/db/client";
import { getVideoService } from "@/server/video";
import {
  deleteEpisodeAction,
  prepareEpisodeUploadAction,
  refreshEpisodeAction,
  setEpisodePublishedAction,
  updateEpisodeAction,
} from "../actions";

const episodeLabels = {
  number: messages.admin.episodes.number,
  name: messages.admin.episodes.name,
  taken: messages.admin.episodes.numberTaken,
  create: messages.admin.episodes.create,
};

export default async function AdminEpisodePage({
  params,
}: PageProps<"/admin/episodes/[id]">) {
  const { id } = await params;
  await requireAdmin();
  const episode = await getAdminEpisode(id, db);
  if (!episode) notFound();

  const { status, bunnyVideoId } = episode;
  const watchable = status === "READY" || status === "PUBLISHED";
  const label = `${messages.title.episode} ${episode.number}`;

  return (
    <div className="flex max-w-xl flex-col gap-10">
      <div className="flex flex-col gap-2">
        <Link
          href={routes.admin.title(episode.title.id)}
          className="self-start rounded-sm text-sm text-muted-foreground hover:text-foreground"
        >
          {episode.title.name}
        </Link>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="font-heading text-3xl font-bold">{label}</h1>
          <StatusBadge status={status} />
        </div>
      </div>

      <EpisodeStatus
        id={episode.id}
        processing={status === "PROCESSING"}
        error={status === "FAILED" ? parseVideoError(episode.error) : null}
        canRefresh={Boolean(bunnyVideoId) && !watchable}
        refreshAction={refreshEpisodeAction}
      />

      {watchable && bunnyVideoId ? (
        <section
          aria-labelledby="preview-heading"
          className="flex flex-col gap-3"
        >
          <h2 id="preview-heading" className="font-heading text-xl font-bold">
            {messages.admin.episodes.previewHeading}
          </h2>
          <VideoPlayer
            src={getVideoService().embedUrl(bunnyVideoId)}
            title={`${episode.title.name} - ${label}`}
          />
        </section>
      ) : null}

      <ContentActions
        id={episode.id}
        status={status}
        publishAction={setEpisodePublishedAction}
        deleteAction={deleteEpisodeAction}
      />

      {status === "PUBLISHED" ? (
        <p className="text-sm text-muted-foreground">
          {messages.admin.episodes.unpublishFirst}
        </p>
      ) : status !== "PROCESSING" ? (
        <EpisodeUploader
          episodeId={episode.id}
          replacing={status === "READY"}
          prepare={prepareEpisodeUploadAction}
          refresh={refreshEpisodeAction}
        />
      ) : null}

      <section aria-labelledby="edit-heading" className="flex flex-col gap-4">
        <h2 id="edit-heading" className="font-heading text-xl font-bold">
          {messages.admin.episodes.editHeading}
        </h2>
        <NumberedForm
          labels={episodeLabels}
          step="1"
          action={updateEpisodeAction}
          id={episode.id}
          number={episode.number}
          name={episode.name ?? ""}
        />
      </section>
    </div>
  );
}
