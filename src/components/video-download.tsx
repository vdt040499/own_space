import { Suspense } from "react";
import { DownloadLink } from "@/components/download-link";
import { routes } from "@/lib/routes";
import { messages } from "@/messages/en";
import { mp4Height } from "@/server/downloads/mp4-height";

type Props = {
  slug: string;
  /** The provider's id. It stays on the server. */
  videoId: string;
};

async function Mp4Link({ slug, videoId }: Props) {
  const height = await mp4Height(videoId);
  if (!height) return null;
  return (
    <DownloadLink href={routes.downloads.video(slug)}>
      {messages.watch.download} ({height}p)
    </DownloadLink>
  );
}

/**
 * The download button of a video that has an MP4 file. Render it only for an
 * account that may download. The page does not wait for the provider's answer;
 * the empty box keeps the place, so nothing below it moves.
 */
export function VideoDownload(props: Props) {
  return (
    <Suspense fallback={<div className="h-11" />}>
      <Mp4Link {...props} />
    </Suspense>
  );
}
