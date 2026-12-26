/** Limits for video uploads and playback. */

export const MAX_VIDEO_BYTES = 20 * 1024 ** 3;
/** How long one upload signature stays valid; a resume needs a new one after. */
export const UPLOAD_SIGNATURE_SECONDS = 24 * 60 * 60;
/** How long a player link works. A copied link stops working after this. */
export const EMBED_TOKEN_SECONDS = 6 * 60 * 60;
/** A video that never got its file is deleted at the provider after this. */
export const UNUSED_VIDEO_MS = 48 * 60 * 60 * 1000;
/** A video still PROCESSING after this is marked FAILED (`timeout`). */
export const PROCESSING_LIMIT_MS = 24 * 60 * 60 * 1000;
/** The provider makes MP4 files up to this height. */
export const MP4_MAX_HEIGHT = 1080;
