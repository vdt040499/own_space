"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import type { ActionResult } from "@/lib/action-result";
import { MAX_VIDEO_BYTES } from "@/lib/video-limits";
import { uploadVideo, type SignedVideo } from "@/lib/video-upload";
import { messages } from "@/messages/vi";
import { ERROR_CLASS } from "./form-styles";

type Prepare = (input: unknown) => Promise<ActionResult<SignedVideo>>;
type Refresh = (input: unknown) => Promise<ActionResult<unknown>>;

type Phase =
  | { name: "idle" }
  | { name: "starting" }
  | { name: "uploading"; percent: number }
  | { name: "paused"; percent: number }
  | { name: "failed"; message: string; retry: boolean }
  | { name: "done" };

const text = messages.admin.videoUploader;

/**
 * Picks one video and uploads it straight to the provider. Pausing keeps the
 * file, and continuing asks for a fresh signature.
 */
export function EpisodeUploader({
  episodeId,
  replacing,
  prepare,
  refresh,
}: {
  episodeId: string;
  /** True when the episode already has a video that this upload replaces. */
  replacing: boolean;
  prepare: Prepare;
  refresh: Refresh;
}) {
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>({ name: "idle" });
  const file = useRef<File | null>(null);
  const pause = useRef<(() => void) | null>(null);
  const percent = useRef(0);

  const busy = phase.name === "starting" || phase.name === "uploading";

  // Leaving the page would stop the upload.
  useEffect(() => {
    if (!busy) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [busy]);

  async function start(picked: File) {
    file.current = picked;
    setPhase({ name: "starting" });
    const signed = await prepare({ id: episodeId }).catch(() => null);
    if (!signed?.ok) {
      return setPhase({
        name: "failed",
        message: messages.admin.errors[signed?.error ?? "unexpected"],
        retry: true,
      });
    }
    setPhase({ name: "uploading", percent: percent.current });
    const upload = uploadVideo(picked, signed.data, (value) => {
      percent.current = value;
      setPhase({ name: "uploading", percent: value });
    });
    pause.current = upload.pause;
    try {
      await upload.done;
    } catch {
      return setPhase({ name: "failed", message: text.failed, retry: true });
    }
    setPhase({ name: "done" });
    // If this fails, the server's own check picks the video up.
    await refresh({ id: episodeId }).catch(() => null);
    router.refresh();
  }

  return (
    <section aria-labelledby="video-heading" className="flex flex-col gap-3">
      <h2 id="video-heading" className="font-heading text-xl font-bold">
        {replacing ? text.replaceHeading : text.heading}
      </h2>
      <p className="text-sm text-muted-foreground">{text.hint}</p>
      <label className="text-sm">
        <span className="sr-only">{text.choose}</span>
        <input
          type="file"
          accept="video/*"
          data-testid="video-input"
          disabled={busy}
          onChange={(event) => {
            const picked = event.target.files?.[0];
            event.target.value = "";
            if (!picked) return;
            percent.current = 0;
            if (
              !picked.type.startsWith("video/") ||
              picked.size < 1 ||
              picked.size > MAX_VIDEO_BYTES
            ) {
              return setPhase({
                name: "failed",
                message: text.invalid,
                retry: false,
              });
            }
            void start(picked);
          }}
        />
      </label>
      <div role="status" className="text-sm text-muted-foreground">
        {phase.name === "starting" ? text.starting : null}
        {phase.name === "uploading"
          ? `${text.uploading} ${phase.percent}%`
          : null}
        {phase.name === "paused" ? `${text.paused} ${phase.percent}%` : null}
        {phase.name === "done" ? text.done : null}
      </div>
      {phase.name === "failed" ? (
        <p role="alert" className={ERROR_CLASS}>
          {phase.message}
        </p>
      ) : null}
      {phase.name === "uploading" ? (
        <Button
          type="button"
          variant="outline"
          size="lg"
          className="self-start"
          onClick={() => {
            pause.current?.();
            setPhase({ name: "paused", percent: percent.current });
          }}
        >
          {text.pause}
        </Button>
      ) : null}
      {phase.name === "paused" || (phase.name === "failed" && phase.retry) ? (
        <Button
          type="button"
          size="lg"
          className="self-start"
          onClick={() => {
            if (file.current) void start(file.current);
          }}
        >
          {text.resume}
        </Button>
      ) : null}
    </section>
  );
}
