/** Why an admin action did not do what was asked. The UI maps each to Vietnamese text. */
export type AdminErrorCode =
  | "invalid"
  | "not_found"
  | "conflict"
  | "wrong_status"
  | "publish_requirements"
  | "video_publish_requirements"
  | "owner_only"
  | "too_many"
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
