import { VideoPlayer } from "@/components/video-player";
import { parseVideoError } from "@/lib/video-error";
import { messages } from "@/messages/vi";
import { getVideoService } from "@/server/video";
import {
  prepareVideoUploadAction,
  refreshVideoAction,
} from "@/app/admin/titles/actions";
import { VideoStatus } from "./video-status";
import { VideoUploader } from "./video-uploader";

/** A video title's file: processing status, preview and upload. */
export function VideoSection({
  titleId,
  titleName,
  published,
  video,
}: {
  titleId: string;
  titleName: string;
  published: boolean;
  video: {
    status: "DRAFT" | "PROCESSING" | "READY" | "PUBLISHED" | "FAILED";
    bunnyVideoId: string | null;
    error: string | null;
  };
}) {
  const { status, bunnyVideoId } = video;
  const ready = status === "READY";

  return (
    <div className="flex max-w-xl flex-col gap-6">
      <VideoStatus
        id={titleId}
        processing={status === "PROCESSING"}
        error={status === "FAILED" ? parseVideoError(video.error) : null}
        canRefresh={Boolean(bunnyVideoId) && !ready}
        refreshAction={refreshVideoAction}
      />

      {ready && bunnyVideoId ? (
        <section
          aria-labelledby="preview-heading"
          className="flex flex-col gap-3"
        >
          <h2 id="preview-heading" className="font-heading text-xl font-bold">
            {messages.admin.video.previewHeading}
          </h2>
          <VideoPlayer
            src={getVideoService().embedUrl(bunnyVideoId)}
            title={titleName}
          />
        </section>
      ) : null}

      {published ? (
        <p className="text-sm text-muted-foreground">
          {messages.admin.video.unpublishFirst}
        </p>
      ) : status !== "PROCESSING" ? (
        <VideoUploader
          titleId={titleId}
          replacing={ready}
          prepare={prepareVideoUploadAction}
          refresh={refreshVideoAction}
        />
      ) : null}
    </div>
  );
}
