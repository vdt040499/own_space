/** Limits for uploaded originals and the WebP files made from them. */

/** Largest original the server accepts (checked again after upload). */
export const MAX_UPLOAD_BYTES = 30 * 1024 * 1024;
export const MAX_PAGES_PER_CHAPTER = 300;
/** Guards against decompression bombs: a small file that decodes huge. */
export const MAX_INPUT_PIXELS = 100_000_000;
export const PAGE_MAX_WIDTH = 1600;
export const COVER_MAX_WIDTH = 600;
export const WEBP_QUALITY = 82;
/** WebP cannot encode more than 16383 px, so taller pages are sliced. */
export const MAX_PAGE_HEIGHT = 4096;
/** How long a signed upload URL stays valid. */
export const UPLOAD_URL_TTL_SECONDS = 600;
/** Most upload URLs one request may ask for. */
export const MAX_UPLOADS_PER_REQUEST = 50;
/** Files the browser uploads at the same time. */
export const UPLOAD_CONCURRENCY = 3;
