"use client";

import { ArrowDown, ArrowUp, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import type { ActionResult } from "@/lib/action-result";
import { uploadFileInfo } from "@/lib/admin-schemas";
import {
  MAX_PAGES_PER_CHAPTER,
  MAX_UPLOADS_PER_REQUEST,
  UPLOAD_CONCURRENCY,
} from "@/lib/image-limits";
import { moveItem, naturalSortFiles } from "@/lib/page-order";
import { runQueue, uploadFile } from "@/lib/upload-client";
import { messages } from "@/messages/vi";
import { ERROR_CLASS } from "./form-styles";

type RequestUploads = (input: unknown) => Promise<
  ActionResult<{
    uploads: { key: string; url: string; headers: Record<string, string> }[];
  }>
>;
type StartProcessing = (input: unknown) => Promise<ActionResult<null>>;

type Item = { id: string; file: File } & (
  | { status: "queued" | "failed" }
  | { status: "uploading"; percent: number }
  | { status: "uploaded"; key: string }
);

const text = messages.admin.uploader;

const fileInfo = (file: File) => ({
  name: file.name,
  size: file.size,
  type: file.type,
});

/** A preview of a picked file. The object URL lives as long as the effect. */
function Thumbnail({ file }: { file: File }) {
  const ref = useRef<HTMLImageElement>(null);
  useEffect(() => {
    const url = URL.createObjectURL(file);
    if (ref.current) ref.current.src = url;
    return () => URL.revokeObjectURL(url);
  }, [file]);
  // A local object URL: there is nothing for next/image to optimize.
  // eslint-disable-next-line @next/next/no-img-element
  return <img ref={ref} alt="" className="h-16 w-12 rounded-sm object-cover" />;
}

/**
 * Picks the page images of one chapter, uploads them straight to storage,
 * lets the admin put them in order and starts processing.
 */
export function ChapterUploader({
  chapterId,
  replacing,
  requestUploads,
  startProcessing,
}: {
  chapterId: string;
  /** True when the chapter already has pages that this upload replaces. */
  replacing: boolean;
  requestUploads: RequestUploads;
  startProcessing: StartProcessing;
}) {
  const router = useRouter();
  const [items, setItems] = useState<Item[]>([]);
  const [rejected, setRejected] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const dragged = useRef<number | null>(null);

  const patch = (id: string, next: Item) =>
    setItems((current) => current.map((i) => (i.id === id ? next : i)));

  /**
   * Signs and uploads one batch at a time, so a signed URL is never older than
   * the batch it belongs to. A retry signs again for the same reason.
   */
  async function upload(targets: Item[]) {
    setError(null);
    for (let at = 0; at < targets.length; at += MAX_UPLOADS_PER_REQUEST) {
      const batch = targets.slice(at, at + MAX_UPLOADS_PER_REQUEST);
      const signed = await requestUploads({
        chapterId,
        files: batch.map(({ file }) => fileInfo(file)),
      }).catch(() => null);
      if (!signed?.ok) {
        setError(messages.admin.errors[signed?.error ?? "unexpected"]);
        batch.forEach(({ id, file }) =>
          patch(id, { id, file, status: "failed" }),
        );
        continue;
      }
      const tasks = batch.map(({ id, file }, index) => async () => {
        const { key, url, headers } = signed.data.uploads[index]!;
        patch(id, { id, file, status: "uploading", percent: 0 });
        await uploadFile(url, headers, file, (percent) =>
          patch(id, { id, file, status: "uploading", percent }),
        );
        patch(id, { id, file, status: "uploaded", key });
      });
      const { failed } = await runQueue(tasks, UPLOAD_CONCURRENCY);
      for (const index of failed) {
        const { id, file } = batch[index]!;
        patch(id, { id, file, status: "failed" });
      }
    }
  }

  function onPick(files: File[]) {
    const accepted: File[] = [];
    const refused: string[] = [];
    for (const file of naturalSortFiles(files)) {
      if (uploadFileInfo.safeParse(fileInfo(file)).success) accepted.push(file);
      else refused.push(file.name);
    }
    setRejected(refused);
    const added: Item[] = accepted.map((file) => ({
      id: crypto.randomUUID(),
      file,
      status: "queued",
    }));
    setItems((current) => [...current, ...added]);
    void upload(added);
  }

  async function onProcess() {
    const keys = items.flatMap((i) => (i.status === "uploaded" ? [i.key] : []));
    setStarting(true);
    setError(null);
    const result = await startProcessing({ chapterId, keys }).catch(() => null);
    setStarting(false);
    if (!result?.ok) {
      return setError(messages.admin.errors[result?.error ?? "unexpected"]);
    }
    // Processing deletes the originals, so these keys must not be sent twice.
    setItems([]);
    router.refresh();
  }

  const move = (from: number, to: number) =>
    setItems((current) => moveItem(current, from, to));

  const busy = items.some(
    (i) => i.status === "queued" || i.status === "uploading",
  );
  const tooMany = items.length > MAX_PAGES_PER_CHAPTER;
  const ready =
    items.length > 0 && !tooMany && items.every((i) => i.status === "uploaded");

  return (
    <section aria-labelledby="upload-heading" className="flex flex-col gap-3">
      <h2 id="upload-heading" className="font-heading text-xl font-bold">
        {replacing ? text.replaceHeading : text.heading}
      </h2>
      <p className="text-sm text-muted-foreground">{text.hint}</p>
      <label className="text-sm">
        <span className="sr-only">{text.choose}</span>
        <input
          type="file"
          multiple
          accept="image/jpeg,image/png,image/webp"
          data-testid="pages-input"
          disabled={busy || starting}
          onChange={(event) => {
            const files = Array.from(event.target.files ?? []);
            event.target.value = "";
            if (files.length > 0) onPick(files);
          }}
        />
      </label>

      {rejected.length > 0 ? (
        <p role="alert" className={ERROR_CLASS}>
          {text.rejected} {rejected.join(", ")}
        </p>
      ) : null}

      {items.length > 0 ? (
        <ol aria-label={text.list} className="flex flex-col gap-2">
          {items.map((item, index) => (
            <li
              key={item.id}
              data-testid="upload-item"
              draggable
              onDragStart={() => (dragged.current = index)}
              onDragOver={(event) => event.preventDefault()}
              onDrop={(event) => {
                event.preventDefault();
                if (dragged.current !== null) move(dragged.current, index);
                dragged.current = null;
              }}
              className="flex items-center gap-3 rounded-md border border-border p-2"
            >
              <span className="w-8 text-right text-sm text-muted-foreground">
                {index + 1}
              </span>
              <Thumbnail file={item.file} />
              <span className="min-w-0 flex-1">
                <span
                  data-testid="upload-name"
                  className="block truncate text-sm"
                >
                  {item.file.name}
                </span>
                <span
                  className={
                    item.status === "failed"
                      ? ERROR_CLASS
                      : "text-xs text-muted-foreground"
                  }
                >
                  {item.status === "uploading"
                    ? `${text.uploading} ${item.percent}%`
                    : text[item.status]}
                </span>
              </span>
              {item.status === "failed" ? (
                <Button
                  type="button"
                  variant="outline"
                  size="lg"
                  onClick={() => {
                    patch(item.id, {
                      id: item.id,
                      file: item.file,
                      status: "queued",
                    });
                    void upload([item]);
                  }}
                >
                  {text.retry}
                </Button>
              ) : null}
              <Button
                type="button"
                variant="ghost"
                size="icon-lg"
                aria-label={`${text.moveUp}: ${item.file.name}`}
                disabled={index === 0}
                onClick={() => move(index, index - 1)}
              >
                <ArrowUp aria-hidden="true" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon-lg"
                aria-label={`${text.moveDown}: ${item.file.name}`}
                disabled={index === items.length - 1}
                onClick={() => move(index, index + 1)}
              >
                <ArrowDown aria-hidden="true" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon-lg"
                aria-label={`${text.remove}: ${item.file.name}`}
                onClick={() =>
                  setItems((current) => current.filter((i) => i.id !== item.id))
                }
              >
                <X aria-hidden="true" />
              </Button>
            </li>
          ))}
        </ol>
      ) : null}

      {tooMany ? (
        <p role="alert" className={ERROR_CLASS}>
          {text.tooMany}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className={ERROR_CLASS}>
          {error}
        </p>
      ) : null}
      <Button
        type="button"
        size="lg"
        className="self-start"
        disabled={!ready || starting}
        onClick={() => void onProcess()}
      >
        {starting ? text.starting : text.process}
      </Button>
    </section>
  );
}
