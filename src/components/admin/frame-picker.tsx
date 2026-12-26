"use client";

import { useRef, useState } from "react";
import { ERROR_CLASS } from "@/components/form-styles";
import { Button } from "@/components/ui/button";
import { formatDuration } from "@/lib/format-duration";
import { messages } from "@/messages/en";

const texts = messages.admin.cover;
const JPEG_QUALITY = 0.92;
/** A video often opens on black, so start a little later. */
const FIRST_LOOK = 0.1;
/** The very end may have no frame to show. */
const END_GAP_SECONDS = 0.1;

/**
 * A slider over a video. The frame at the chosen second is always on screen,
 * so the admin sees what they pick.
 */
export function FramePicker({
  src,
  onPick,
}: {
  /** On this site, or the canvas could not be read. */
  src: string;
  onPick: (frame: File) => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  /** The second the slider stands at, and the one the video was last sent to. */
  const wanted = useRef(0);
  const asked = useRef(0);
  const [end, setEnd] = useState(0);
  const [second, setSecond] = useState(0);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");

  function seek() {
    if (!video.current) return;
    asked.current = wanted.current;
    video.current.currentTime = wanted.current;
  }

  function show(at: number, last = end) {
    wanted.current = Math.min(Math.max(at, 0), last);
    setSecond(wanted.current);
    setState("loading");
    // While one frame loads the slider may move on; `onSeeked` catches up, so
    // a fast drag does not ask for every frame on its way.
    if (!video.current?.seeking) seek();
  }

  function take() {
    const shown = video.current;
    if (!shown) return;
    const canvas = document.createElement("canvas");
    canvas.width = shown.videoWidth;
    canvas.height = shown.videoHeight;
    canvas.getContext("2d")?.drawImage(shown, 0, 0);
    canvas.toBlob(
      (blob) => {
        if (!blob) return setState("failed");
        onPick(new File([blob], "frame.jpg", { type: blob.type }));
      },
      "image/jpeg",
      JPEG_QUALITY,
    );
  }

  if (state === "failed") {
    return (
      <p role="alert" className={ERROR_CLASS}>
        {texts.frameFailed}
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-3">
      <div className="relative overflow-hidden rounded-md bg-black">
        <video
          ref={video}
          src={src}
          muted
          playsInline
          preload="auto"
          data-testid="frame-video"
          className="aspect-video w-full object-contain"
          onLoadedMetadata={({ currentTarget: { duration } }) => {
            const last = Math.max(0, duration - END_GAP_SECONDS);
            setEnd(last);
            show(duration * FIRST_LOOK, last);
          }}
          onSeeked={() => {
            if (asked.current === wanted.current) setState("ready");
            else seek();
          }}
          onError={() => setState("failed")}
        />
        {state === "loading" ? (
          <p
            role="status"
            className="absolute right-2 bottom-2 rounded-sm bg-black/70 px-2 py-1 text-xs text-white"
          >
            {texts.loadingFrame}
          </p>
        ) : null}
      </div>
      <div className="flex items-center gap-3 text-sm">
        <input
          type="range"
          min={0}
          max={end}
          step={0.1}
          value={second}
          disabled={end === 0}
          aria-label={texts.second}
          aria-valuetext={formatDuration(second)}
          className="h-11 min-w-0 flex-1 accent-primary"
          onChange={(event) => show(Number(event.target.value))}
        />
        <span className="tabular-nums">
          {formatDuration(second)} / {formatDuration(end)}
        </span>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button
          size="lg"
          variant="outline"
          aria-label={texts.back}
          disabled={end === 0}
          onClick={() => show(second - 1)}
        >
          −1 s
        </Button>
        <Button
          size="lg"
          variant="outline"
          aria-label={texts.forward}
          disabled={end === 0}
          onClick={() => show(second + 1)}
        >
          +1 s
        </Button>
        <Button size="lg" disabled={state !== "ready"} onClick={take}>
          {texts.useFrame}
        </Button>
      </div>
    </div>
  );
}
