"use client";

import { useRef, useState } from "react";
import { ERROR_CLASS } from "@/components/form-styles";
import { Button } from "@/components/ui/button";
import {
  MAX_ZOOM,
  START,
  cropOf,
  moveBy,
  zoomTo,
  type Crop,
} from "@/lib/cover-crop";
import { cn } from "@/lib/utils";
import { messages } from "@/messages/en";

const texts = messages.admin.cover;
/** How far one press of an arrow key moves the picture, in frames. */
const KEY_STEP = 0.02;
const KEYS: Record<string, readonly [number, number]> = {
  ArrowLeft: [-KEY_STEP, 0],
  ArrowRight: [KEY_STEP, 0],
  ArrowUp: [0, -KEY_STEP],
  ArrowDown: [0, KEY_STEP],
};
const percent = (part: number) => `${part * 100}%`;

/** The picture in the cover's own shape, to drag and zoom before saving. */
export function CoverCropper({
  src,
  wide,
  busy,
  onSave,
  onCancel,
}: {
  src: string;
  /** 16:9 instead of 2:3. */
  wide: boolean;
  busy: boolean;
  onSave: (crop: Crop) => void;
  onCancel: () => void;
}) {
  const frame = wide ? 16 / 9 : 2 / 3;
  const [framing, setFraming] = useState(START);
  /** Width divided by height, once the browser has read the picture. */
  const [image, setImage] = useState<number | null>(null);
  const [unreadable, setUnreadable] = useState(false);
  const last = useRef<{ x: number; y: number } | null>(null);
  const crop = image ? cropOf(framing, image, frame) : null;

  function move(by: readonly [number, number]) {
    if (image && !busy) setFraming((now) => moveBy(now, by, image, frame));
  }

  return (
    <div className="flex flex-col gap-4">
      <div
        role="group"
        aria-label={texts.frame}
        tabIndex={0}
        data-testid="cover-frame"
        className={cn(
          "relative mx-auto cursor-grab touch-none overflow-hidden rounded-md bg-black select-none focus-visible:outline-2 focus-visible:outline-ring active:cursor-grabbing",
          wide ? "aspect-video w-full" : "aspect-[2/3] w-64 max-w-full",
        )}
        onPointerDown={(event) => {
          if (event.button !== 0) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          last.current = { x: event.clientX, y: event.clientY };
        }}
        onPointerMove={(event) => {
          if (!last.current) return;
          const { clientX: x, clientY: y, currentTarget } = event;
          const { width, height } = currentTarget.getBoundingClientRect();
          move([(x - last.current.x) / width, (y - last.current.y) / height]);
          last.current = { x, y };
        }}
        onLostPointerCapture={() => {
          last.current = null;
        }}
        onKeyDown={(event) => {
          const by = KEYS[event.key];
          if (!by) return;
          event.preventDefault();
          move(by);
        }}
      >
        {/* A file in this browser: there is nothing for next/image to do. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={src}
          alt=""
          draggable={false}
          className={cn("absolute max-w-none", !crop && "invisible")}
          style={
            crop
              ? {
                  width: percent(1 / crop.width),
                  height: percent(1 / crop.height),
                  left: percent(-crop.left / crop.width),
                  top: percent(-crop.top / crop.height),
                }
              : undefined
          }
          onLoad={({ currentTarget: { naturalWidth, naturalHeight } }) =>
            setImage(naturalWidth / naturalHeight)
          }
          onError={() => setUnreadable(true)}
        />
      </div>
      {unreadable ? (
        <p role="alert" className={ERROR_CLASS}>
          {texts.unreadable}
        </p>
      ) : (
        <p className="text-sm text-muted-foreground">{texts.frameHint}</p>
      )}
      <label className="flex items-center gap-3 text-sm">
        {texts.zoom}
        <input
          type="range"
          min={1}
          max={MAX_ZOOM}
          step={0.01}
          value={framing.zoom}
          disabled={!image || busy}
          className="h-11 min-w-0 flex-1 accent-primary"
          onChange={(event) => {
            const zoom = Number(event.target.value);
            if (image) setFraming((now) => zoomTo(now, zoom, image, frame));
          }}
        />
      </label>
      <div className="flex flex-wrap gap-2">
        <Button
          size="lg"
          disabled={!crop || busy}
          onClick={() => crop && onSave(crop)}
        >
          {texts.save}
        </Button>
        <Button size="lg" variant="outline" disabled={busy} onClick={onCancel}>
          {texts.cancel}
        </Button>
      </div>
    </div>
  );
}
