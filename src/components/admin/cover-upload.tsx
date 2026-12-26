"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { ERROR_CLASS, FILE_INPUT_CLASS } from "@/components/form-styles";
import { Button } from "@/components/ui/button";
import type { ActionResult } from "@/lib/action-result";
import type { Crop } from "@/lib/cover-crop";
import { uploadFile } from "@/lib/upload-client";
import { messages } from "@/messages/en";
import { ActionError, fieldErrorText } from "./action-message";
import { CoverCropper } from "./cover-cropper";
import { Panel } from "./panel";
import { VideoPictures } from "./video-pictures";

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

/** A picture to frame. `url` shows it, and is given back when it closes. */
type Picture = { file: File; url: string; fromVideo: boolean };

const texts = messages.admin.cover;

function Failure({ message }: { message: string | ActionResult<unknown> }) {
  if (typeof message === "string") {
    return (
      <p role="alert" className={ERROR_CLASS}>
        {message}
      </p>
    );
  }
  const field = message.ok ? null : fieldErrorText(message.fieldErrors?.file);
  return (
    <>
      <ActionError state={message} />
      {field ? (
        <p role="alert" className={ERROR_CLASS}>
          {field}
        </p>
      ) : null}
    </>
  );
}

/**
 * Picks a picture from a file or from the title's own video and lets the admin
 * frame it. Then uploads it straight to storage with a signed URL and asks the
 * server to check it, cut it and convert it.
 */
export function CoverUpload({
  titleId,
  coverUrl,
  requestUpload,
  processCover,
  wide = false,
  hasVideo = false,
}: {
  /** Videos show a 16:9 cover, comics 2:3. */
  wide?: boolean;
  /** The title has a finished video to take a picture from. */
  hasVideo?: boolean;
  titleId: string;
  /** Address of the current cover, or null. */
  coverUrl: string | null;
  requestUpload: RequestUpload;
  processCover: ProcessCover;
}) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [phase, setPhase] = useState<Phase>({ name: "idle" });
  /** What the dialog shows: the video's pictures, or one to frame. */
  const [step, setStep] = useState<"video" | Picture | null>(null);
  const picture = step === "video" ? null : step;
  const busy = phase.name === "uploading" || phase.name === "processing";

  function open(next: "video" | Picture) {
    if (picture) URL.revokeObjectURL(picture.url);
    setPhase({ name: "idle" });
    setStep(next);
    if (!dialog.current?.open) dialog.current?.showModal();
  }

  const frame = (file: File, fromVideo: boolean) =>
    open({ file, url: URL.createObjectURL(file), fromVideo });

  function onClosed() {
    // The event comes a moment after closing; by then it may be open again.
    if (dialog.current?.open) return;
    if (picture) URL.revokeObjectURL(picture.url);
    setStep(null);
  }

  async function save({ file, fromVideo }: Picture, crop: Crop) {
    try {
      setPhase({ name: "uploading", percent: 0 });
      const signed = await requestUpload({
        titleId,
        file: { name: file.name, size: file.size, type: file.type },
      });
      if (!signed.ok) return setPhase({ name: "failed", message: signed });

      const { key, url, headers } = signed.data;
      await uploadFile(url, headers, file, (percent) =>
        setPhase({ name: "uploading", percent }),
      );
      setPhase({ name: "processing" });
      const done = await processCover({ titleId, key, crop, fromVideo });
      if (!done.ok) return setPhase({ name: "failed", message: done });
      setPhase({ name: "done" });
      dialog.current?.close();
      router.refresh();
    } catch {
      setPhase({ name: "failed", message: messages.admin.errors.storage });
    }
  }

  return (
    <Panel id="cover" heading={texts.title}>
      {coverUrl ? (
        // The cover comes from the CDN or the dev route, so next/image adds nothing here.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={coverUrl}
          alt={texts.alt}
          className={`rounded-md object-cover ${wide ? "aspect-video w-full max-w-80" : "aspect-[2/3] w-40"}`}
        />
      ) : (
        <p className="text-muted-foreground">{texts.none}</p>
      )}
      <label className="text-sm">
        <span className="sr-only">{texts.choose}</span>
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className={FILE_INPUT_CLASS}
          data-testid="cover-input"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) frame(file, false);
          }}
        />
      </label>
      {hasVideo ? (
        <Button
          size="lg"
          variant="outline"
          className="self-start"
          onClick={() => open("video")}
        >
          {texts.fromVideo}
        </Button>
      ) : null}
      <p role="status" className="text-sm text-muted-foreground empty:sr-only">
        {phase.name === "done" ? texts.done : null}
      </p>

      <dialog
        ref={dialog}
        aria-label={texts.title}
        className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-2xl overflow-y-auto rounded-lg border border-border bg-card p-4 text-foreground backdrop:bg-black/70 md:p-5"
        // Closing halfway through saving would hide whether it worked.
        onCancel={(event) => {
          if (busy) event.preventDefault();
        }}
        onClose={onClosed}
      >
        {step === "video" ? (
          <div className="flex flex-col gap-6">
            <VideoPictures
              titleId={titleId}
              onPick={(file) => frame(file, true)}
            />
            <Button
              size="lg"
              variant="outline"
              className="self-start"
              onClick={() => dialog.current?.close()}
            >
              {texts.cancel}
            </Button>
          </div>
        ) : null}
        {picture ? (
          <div className="flex flex-col gap-4">
            <CoverCropper
              src={picture.url}
              wide={wide}
              busy={busy}
              onSave={(crop) => void save(picture, crop)}
              onCancel={() =>
                picture.fromVideo ? open("video") : dialog.current?.close()
              }
            />
            <p
              role="status"
              className="text-sm text-muted-foreground empty:sr-only"
            >
              {phase.name === "uploading"
                ? `${texts.uploading} ${phase.percent}%`
                : null}
              {phase.name === "processing" ? texts.processing : null}
            </p>
            {phase.name === "failed" ? (
              <Failure message={phase.message} />
            ) : null}
          </div>
        ) : null}
      </dialog>
    </Panel>
  );
}
