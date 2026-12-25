/** Where one file goes: its key, and the signed PUT that stores it. */
export type UploadTicket = {
  key: string;
  url: string;
  /** Headers the browser must send with the PUT. */
  headers: Record<string, string>;
};

/**
 * PUTs a file straight to storage with a signed URL. Uses XMLHttpRequest
 * because `fetch` cannot report upload progress.
 *
 * @param onProgress - Called with a 0-100 percentage.
 * @throws {Error} When the network fails or storage answers with an error.
 */
export function uploadFile(
  url: string,
  headers: Record<string, string>,
  file: Blob,
  onProgress: (percent: number) => void = () => {},
): Promise<void> {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open("PUT", url);
    for (const [name, value] of Object.entries(headers)) {
      request.setRequestHeader(name, value);
    }
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) {
        onProgress(Math.round((event.loaded / event.total) * 100));
      }
    };
    request.onload = () => {
      if (request.status >= 200 && request.status < 300) resolve();
      else reject(new Error(`Upload failed with status ${request.status}`));
    };
    request.onerror = () => reject(new Error("Upload failed: network error"));
    request.onabort = () => reject(new Error("Upload aborted"));
    request.send(file);
  });
}

/**
 * Runs tasks with at most `concurrency` in flight, starting them in order. A
 * task that fails does not stop the others.
 *
 * @returns The indices of the failed tasks, ascending.
 */
export async function runQueue(
  tasks: readonly (() => Promise<void>)[],
  concurrency: number,
): Promise<{ failed: number[] }> {
  const failed: number[] = [];
  let next = 0;
  const worker = async () => {
    while (next < tasks.length) {
      const index = next++;
      try {
        await tasks[index]!();
      } catch {
        failed.push(index);
      }
    }
  };
  await Promise.all(
    Array.from({ length: Math.min(concurrency, tasks.length) }, worker),
  );
  return { failed: failed.sort((a, b) => a - b) };
}
