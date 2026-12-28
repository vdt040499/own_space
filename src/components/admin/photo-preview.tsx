"use client";

import { useEffect, useRef } from "react";
import { straightenScale, type PhotoEdit } from "@/lib/photo-edit";
import { applyTone } from "@/lib/photo-tone";
import { messages } from "@/messages/en";

/** Long edge of the preview. Small enough to follow a slider on a phone. */
const PREVIEW_EDGE = 1024;
const QUARTER_TURN = Math.PI / 2;

/** Width and height of the picture once its quarter turns are done. */
export function turnedSize(
  image: HTMLImageElement,
  turns: number,
): readonly [width: number, height: number] {
  const { naturalWidth, naturalHeight } = image;
  return turns % 2 === 0
    ? [naturalWidth, naturalHeight]
    : [naturalHeight, naturalWidth];
}

/** Draws an edit like `renderEdit` on the server does, only smaller. */
function draw(
  canvas: HTMLCanvasElement,
  image: HTMLImageElement,
  { mirrored, turns, angle, crop, tone }: PhotoEdit,
): void {
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return;
  const [turnedWidth, turnedHeight] = turnedSize(image, turns);
  const kept = straightenScale(turnedWidth / turnedHeight, angle);
  const [width, height] = [turnedWidth * kept, turnedHeight * kept];
  const part = [width * crop.width, height * crop.height] as const;
  const scale = Math.min(1, PREVIEW_EDGE / Math.max(...part));
  canvas.width = Math.max(1, Math.round(part[0] * scale));
  canvas.height = Math.max(1, Math.round(part[1] * scale));

  // Read upwards: the picture is mirrored, turned, straightened, then cropped.
  context.imageSmoothingQuality = "high";
  context.scale(scale, scale);
  context.translate(width * (0.5 - crop.left), height * (0.5 - crop.top));
  context.rotate((angle * Math.PI) / 180);
  context.rotate(turns * QUARTER_TURN);
  context.scale(mirrored ? -1 : 1, 1);
  context.drawImage(image, -image.naturalWidth / 2, -image.naturalHeight / 2);

  const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
  applyTone(
    {
      data: pixels.data,
      width: canvas.width,
      height: canvas.height,
      channels: 4,
    },
    tone,
    { edge: Math.max(turnedWidth, turnedHeight) * scale, scale },
  );
  context.putImageData(pixels, 0, 0);
}

/** The edited photo on a canvas, never larger than the room it has. */
export function PhotoPreview({
  image,
  mirrored,
  turns,
  angle,
  crop,
  tone,
}: {
  /** Loaded, and from this site, or the canvas could not be read. */
  image: HTMLImageElement;
} & PhotoEdit) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!canvas.current) return;
    // One by one, so dragging the crop frame does not draw the same again.
    draw(canvas.current, image, { mirrored, turns, angle, crop, tone });
  }, [image, mirrored, turns, angle, crop, tone]);
  return (
    <canvas
      ref={canvas}
      role="img"
      aria-label={messages.admin.photos.editor.preview}
      data-testid="photo-preview"
      className="block h-auto max-h-[max(40dvh,calc(100dvh-29rem))] w-auto max-w-full md:max-h-[calc(100dvh-8rem)]"
    />
  );
}
