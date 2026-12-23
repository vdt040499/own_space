import { Upload } from "tus-js-client";

export type SignedVideo = {
  videoId: string;
  endpoint: string;
  headers: Record<string, string>;
};

/**
 * Uploads a video straight to the provider with the resumable TUS protocol.
 * A dropped connection is retried, and picking the same file again for the same
 * video continues where it stopped.
 *
 * @param onProgress - Called with a 0-100 percentage.
 * @returns `done` settles when the upload ends; `pause` stops it for later.
 */
export function uploadVideo(
  file: File,
  signed: SignedVideo,
  onProgress: (percent: number) => void,
): { done: Promise<void>; pause: () => void } {
  let upload!: Upload;
  let paused = false;
  const done = new Promise<void>((resolve, reject) => {
    upload = new Upload(file, {
      endpoint: signed.endpoint,
      headers: signed.headers,
      metadata: { filetype: file.type, title: file.name },
      retryDelays: [0, 3000, 5000, 10_000, 20_000, 60_000],
      // A stored upload belongs to one video, so the video id is in the key.
      fingerprint: async () =>
        [
          "os-video",
          signed.videoId,
          file.name,
          file.size,
          file.lastModified,
        ].join("|"),
      removeFingerprintOnSuccess: true,
      onProgress: (sent, total) => onProgress(Math.floor((sent / total) * 100)),
      onSuccess: () => resolve(),
      onError: reject,
    });
  });
  void upload
    .findPreviousUploads()
    .catch(() => [])
    .then((previous) => {
      if (paused) return;
      if (previous[0]) upload.resumeFromPreviousUpload(previous[0]);
      upload.start();
    });
  return {
    done,
    pause: () => {
      paused = true;
      void upload.abort();
    },
  };
}
