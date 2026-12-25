"use client";

import { useState } from "react";
import type { ActionResult } from "@/lib/action-result";
import { uploadFileInfo } from "@/lib/admin-schemas";
import {
  MAX_UPLOADS_PER_REQUEST,
  UPLOAD_CONCURRENCY,
} from "@/lib/image-limits";
import { naturalSortFiles } from "@/lib/page-order";
import { runQueue, uploadFile, type UploadTicket } from "@/lib/upload-client";
import { messages } from "@/messages/en";

export type UploadItem = { id: string; file: File } & (
  | { status: "queued" | "failed" }
  | { status: "uploading"; percent: number }
  | { status: "uploaded"; key: string }
);

type SignedUploads = ActionResult<{ uploads: UploadTicket[] }>;

const fileInfo = (file: File) => ({
  name: file.name,
  size: file.size,
  type: file.type,
});

/**
 * Picked images on their way to storage: sorts out files of the wrong type,
 * uploads the rest straight to storage and keeps the state of each one.
 *
 * @param options.sign - Asks the server for signed URLs, one per file.
 * @param options.batchSize - Files signed and uploaded together.
 * @param options.onBatch - Called after each batch with the keys that arrived,
 *   in order. Returns an error text to mark those files as failed, or null.
 */
export function useImageUploads({
  sign,
  batchSize = MAX_UPLOADS_PER_REQUEST,
  onBatch,
}: {
  sign: (files: ReturnType<typeof fileInfo>[]) => Promise<SignedUploads>;
  batchSize?: number;
  onBatch?: (keys: string[]) => Promise<string | null>;
}) {
  const [items, setItems] = useState<UploadItem[]>([]);
  const [rejected, setRejected] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);

  const patch = (id: string, next: UploadItem) =>
    setItems((current) => current.map((i) => (i.id === id ? next : i)));
  const fail = ({ id, file }: UploadItem) =>
    patch(id, { id, file, status: "failed" });

  /** Uploads one batch. Returns what arrived, in the order it was picked. */
  async function uploadBatch(
    batch: UploadItem[],
  ): Promise<{ item: UploadItem; key: string }[]> {
    const signed = await sign(batch.map(({ file }) => fileInfo(file))).catch(
      () => null,
    );
    if (!signed?.ok) {
      setError(messages.admin.errors[signed?.error ?? "unexpected"]);
      batch.forEach(fail);
      return [];
    }
    const { uploads } = signed.data;
    const tasks = batch.map(({ id, file }, index) => async () => {
      const { key, url, headers } = uploads[index]!;
      patch(id, { id, file, status: "uploading", percent: 0 });
      await uploadFile(url, headers, file, (percent) =>
        patch(id, { id, file, status: "uploading", percent }),
      );
      patch(id, { id, file, status: "uploaded", key });
    });
    const failed = new Set((await runQueue(tasks, UPLOAD_CONCURRENCY)).failed);
    failed.forEach((index) => fail(batch[index]!));
    return batch.flatMap((item, index) =>
      failed.has(index) ? [] : [{ item, key: uploads[index]!.key }],
    );
  }

  /**
   * Signs and uploads one batch at a time, so a signed URL is never older than
   * the batch it belongs to. A retry signs again for the same reason.
   */
  async function upload(targets: UploadItem[]): Promise<void> {
    setError(null);
    for (let at = 0; at < targets.length; at += batchSize) {
      const arrived = await uploadBatch(targets.slice(at, at + batchSize));
      if (!onBatch || arrived.length === 0) continue;
      const problem = await onBatch(arrived.map(({ key }) => key));
      if (problem) {
        setError(problem);
        arrived.forEach(({ item }) => fail(item));
      }
    }
  }

  /** Adds picked files in file-name order and starts uploading them. */
  function pick(files: File[]): void {
    const accepted: File[] = [];
    const refused: string[] = [];
    for (const file of naturalSortFiles(files)) {
      if (uploadFileInfo.safeParse(fileInfo(file)).success) accepted.push(file);
      else refused.push(file.name);
    }
    setRejected(refused);
    const added: UploadItem[] = accepted.map((file) => ({
      id: crypto.randomUUID(),
      file,
      status: "queued",
    }));
    setItems((current) => [...current, ...added]);
    void upload(added);
  }

  function retry(targets: UploadItem[]): void {
    for (const { id, file } of targets) {
      patch(id, { id, file, status: "queued" });
    }
    void upload(targets);
  }

  const busy = items.some(
    (i) => i.status === "queued" || i.status === "uploading",
  );
  return { items, setItems, rejected, error, setError, busy, pick, retry };
}
