"use client";

import { Button } from "@/components/ui/button";
import type { ActionResult } from "@/lib/action-result";
import { PHOTO_BATCH_SIZE } from "@/lib/image-limits";
import type { UploadTicket } from "@/lib/upload-client";
import { messages } from "@/messages/en";
import { ERROR_CLASS, FILE_INPUT_CLASS } from "@/components/form-styles";
import { useImageUploads } from "./use-image-uploads";

const text = messages.admin.photos;

/**
 * Picks photos for an album and uploads them at once. After each batch the
 * server adds them to the album, so they leave this list and show up in the
 * grid below; only files that failed stay here.
 */
export function PhotoUploader({
  titleId,
  requestUploads,
  addPhotos,
}: {
  titleId: string;
  requestUploads: (
    input: unknown,
  ) => Promise<ActionResult<{ uploads: UploadTicket[] }>>;
  addPhotos: (input: unknown) => Promise<ActionResult<null>>;
}) {
  const { items, setItems, rejected, error, busy, pick, retry } =
    useImageUploads({
      batchSize: PHOTO_BATCH_SIZE,
      sign: (files) => requestUploads({ titleId, files }),
      onBatch: async (keys) => {
        const result = await addPhotos({ titleId, keys }).catch(() => null);
        if (!result?.ok) {
          return messages.admin.errors[result?.error ?? "unexpected"];
        }
        return null;
      },
    });

  const failed = items.filter((item) => item.status === "failed");
  const uploaded = items.filter((item) => item.status === "uploaded").length;
  const total = items.length - failed.length;
  /** Whole files plus the parts under way, so one large photo moves it too. */
  const progress = items.reduce(
    (sum, item) =>
      sum +
      (item.status === "uploaded"
        ? 1
        : item.status === "uploading"
          ? item.percent / 100
          : 0),
    0,
  );

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-muted-foreground">{text.hint}</p>
      <label className="text-sm">
        <span className="sr-only">{text.choose}</span>
        <input
          type="file"
          multiple
          accept="image/jpeg,image/png,image/webp"
          className={FILE_INPUT_CLASS}
          data-testid="photos-input"
          disabled={busy}
          onChange={(event) => {
            const files = Array.from(event.target.files ?? []);
            event.target.value = "";
            if (files.length === 0) return;
            // What arrived before is in the album now; failed files stay.
            setItems((current) => current.filter((i) => i.status === "failed"));
            pick(files);
          }}
        />
      </label>

      {busy ? (
        <label className="flex flex-col gap-1.5 text-sm text-muted-foreground">
          {`${text.uploading} ${Math.min(uploaded + 1, total)} / ${total}`}
          <progress
            value={progress}
            max={total}
            className="h-1.5 w-full appearance-none overflow-hidden rounded-full bg-secondary [&::-moz-progress-bar]:bg-primary [&::-webkit-progress-bar]:bg-transparent [&::-webkit-progress-value]:bg-primary"
          />
        </label>
      ) : null}

      {rejected.length > 0 ? (
        <p role="alert" className={ERROR_CLASS}>
          {messages.admin.uploader.rejected} {rejected.join(", ")}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className={ERROR_CLASS}>
          {error}
        </p>
      ) : null}
      {failed.length > 0 && !busy ? (
        <div className="flex flex-wrap items-center gap-3">
          <p role="alert" className={ERROR_CLASS}>
            {failed.map(({ file }) => file.name).join(", ")} {text.uploadFailed}
          </p>
          <Button
            type="button"
            variant="outline"
            size="lg"
            onClick={() => retry(failed)}
          >
            {text.retryUploads}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="lg"
            onClick={() => setItems([])}
          >
            {text.dismissUploads}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
