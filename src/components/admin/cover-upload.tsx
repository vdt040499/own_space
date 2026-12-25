"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { ActionResult } from "@/lib/action-result";
import { uploadFile } from "@/lib/upload-client";
import { messages } from "@/messages/en";
import { Panel } from "./panel";
import { ActionError, fieldErrorText } from "./action-message";
import { ERROR_CLASS, FILE_INPUT_CLASS } from "@/components/form-styles";

type RequestUpload = (
  input: unknown,
) => Promise<
  ActionResult<{ key: string; url: string; headers: Record<string, string> }>
>;
type ProcessCover = (
  input: unknown,
) => Promise<ActionResult<{ coverKey: string }>>;

type Phase =
  | { name: "idle" }
  | { name: "uploading"; percent: number }
  | { name: "processing" }
  | { name: "done" }
  | { name: "failed"; message: string | ActionResult<unknown> };

/**
 * Picks a cover, uploads it straight to storage with a signed URL, then asks
 * the server to check and convert it.
 */
export function CoverUpload({
  titleId,
  coverUrl,
  requestUpload,
  processCover,
  wide = false,
}: {
  /** Videos show a 16:9 cover, comics 2:3. */
  wide?: boolean;
  titleId: string;
  /** Public URL of the current cover, or null. */
  coverUrl: string | null;
  requestUpload: RequestUpload;
  processCover: ProcessCover;
}) {
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>({ name: "idle" });

  async function onPick(file: File) {
    try {
      setPhase({ name: "uploading", percent: 0 });
      const signed = await requestUpload({
        titleId,
        file: { name: file.name, size: file.size, type: file.type },
      });
      if (!signed.ok) return setPhase({ name: "failed", message: signed });

      await uploadFile(signed.data.url, signed.data.headers, file, (percent) =>
        setPhase({ name: "uploading", percent }),
      );
      setPhase({ name: "processing" });
      const done = await processCover({ titleId, key: signed.data.key });
      if (!done.ok) return setPhase({ name: "failed", message: done });
      setPhase({ name: "done" });
      router.refresh();
    } catch {
      setPhase({ name: "failed", message: messages.admin.errors.storage });
    }
  }

  const failure = phase.name === "failed" ? phase.message : null;
  const failureField =
    failure && typeof failure !== "string" && !failure.ok
      ? fieldErrorText(failure.fieldErrors?.file)
      : null;

  return (
    <Panel id="cover" heading={messages.admin.cover.title}>
      {coverUrl ? (
        // The cover comes from the CDN or the dev route, so next/image adds nothing here.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={coverUrl}
          alt={messages.admin.cover.alt}
          className={`rounded-md object-cover ${wide ? "aspect-video w-full max-w-80" : "aspect-[2/3] w-40"}`}
        />
      ) : (
        <p className="text-muted-foreground">{messages.admin.cover.none}</p>
      )}
      <label className="text-sm">
        <span className="sr-only">{messages.admin.cover.choose}</span>
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className={FILE_INPUT_CLASS}
          data-testid="cover-input"
          disabled={phase.name === "uploading" || phase.name === "processing"}
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) void onPick(file);
          }}
        />
      </label>
      <div
        role="status"
        className="text-sm text-muted-foreground empty:sr-only"
      >
        {phase.name === "uploading"
          ? `${messages.admin.cover.uploading} ${phase.percent}%`
          : null}
        {phase.name === "processing" ? messages.admin.cover.processing : null}
        {phase.name === "done" ? messages.admin.cover.done : null}
      </div>
      {typeof failure === "string" ? (
        <p role="alert" className={ERROR_CLASS}>
          {failure}
        </p>
      ) : (
        <ActionError state={failure} />
      )}
      {failureField ? (
        <p role="alert" className={ERROR_CLASS}>
          {failureField}
        </p>
      ) : null}
    </Panel>
  );
}
