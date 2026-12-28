/** Why an admin action did not do what was asked. The UI maps each to text. */
export type AdminErrorCode =
  | "invalid"
  | "not_found"
  | "conflict"
  | "email_taken"
  | "wrong_status"
  | "publish_requirements"
  | "video_publish_requirements"
  | "owner_only"
  | "album_publish_requirements"
  | "album_kind"
  | "last_photo"
  | "photo_changed"
  | "too_many"
  | "too_many_photos"
  | "storage";

/** What every admin server action returns. Failures are values, not exceptions. */
export type ActionResult<T> =
  | { ok: true; data: T }
  | {
      ok: false;
      error: AdminErrorCode;
      /** Field name to message, set when `error` is `invalid`. */
      fieldErrors?: Record<string, string>;
    };
