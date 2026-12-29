import { VideoDownload } from "@/components/video-download";
import { VIDEO_PLAYER_CLASS } from "@/components/title-layout";
import { VideoPlayer } from "@/components/video-player";
import { parseVideoError } from "@/lib/video-error";
import { messages } from "@/messages/en";
import { getVideoService } from "@/server/video";
import {
  prepareVideoUploadAction,
  refreshVideoAction,
} from "@/app/admin/titles/actions";
import { Panel } from "./panel";
import { VideoStatus } from "./video-status";
import { VideoUploader } from "./video-uploader";

/** A video title's file: processing status, preview and upload. */
export function VideoSection({
  titleId,
  slug,
  titleName,
  published,
  video,
}: {
  titleId: string;
  slug: string;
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
    <div className="flex flex-col gap-6">
      <VideoStatus
        id={titleId}
        processing={status === "PROCESSING"}
        error={status === "FAILED" ? parseVideoError(video.error) : null}
        canRefresh={Boolean(bunnyVideoId) && !ready}
        refreshAction={refreshVideoAction}
      />

      {ready && bunnyVideoId ? (
        <Panel id="preview" heading={messages.admin.video.previewHeading}>
          <div className={VIDEO_PLAYER_CLASS}>
            <VideoPlayer
              src={getVideoService().embedUrl(bunnyVideoId)}
              title={titleName}
            />
          </div>
          <VideoDownload slug={slug} videoId={bunnyVideoId} />
        </Panel>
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
