import "server-only";

/** What the provider says about a video right now. */
export type VideoInfo =
  | { state: "waiting" | "processing" }
  | { state: "ready"; durationSec: number }
  | { state: "failed"; code: "encode_failed" | "upload_failed" };

/** Where and with which headers the browser uploads (TUS protocol). */
export type SignedVideoUpload = {
  endpoint: string;
  headers: Record<string, string>;
};

/** The headers with which a browser continues a download after a break. */
export type FilePart = { range?: string | null; ifRange?: string | null };

/** Everything the app needs from a video provider. Server only. */
export interface VideoService {
  /** Creates an empty video and returns the provider's id for it. */
  create(title: string): Promise<string>;
  signUpload(videoId: string, now?: Date): SignedVideoUpload;
  /** `null` when there is no such video. */
  get(videoId: string): Promise<VideoInfo | null>;
  /** The picture the provider made from the video, or `null` without one. */
  thumbnail(videoId: string): Promise<Buffer | null>;
  /** Every different still the provider made, the default one first. May be empty. */
  thumbnails(videoId: string): Promise<Buffer[]>;
  /** Height of the best MP4 file, such as 720; `null` when there is none. */
  mp4Height(videoId: string): Promise<number | null>;
  /**
   * Opens that file: 200 with all of it, 206 with the part asked for, or 416.
   * `null` when there is none.
   */
  openMp4(videoId: string, part?: FilePart): Promise<Response | null>;
  /** A missing video is not an error. */
  delete(videoId: string): Promise<void>;
  /** The player's address. It expires, so build it on every request. */
  embedUrl(videoId: string, now?: Date): string;
  /** The video id from an authentic webhook, or `null` when it is not authentic. */
  readWebhook(rawBody: string, headers: Headers): { videoId: string } | null;
}

/** The provider could not be reached or refused the request. */
export class VideoError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "VideoError";
  }
}
