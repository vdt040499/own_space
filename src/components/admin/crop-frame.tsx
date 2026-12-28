"use client";

import { useRef } from "react";
import type { Crop } from "@/lib/cover-crop";
import { moveCrop, resizeCrop, type Handle } from "@/lib/photo-edit";
import { messages } from "@/messages/en";

const text = messages.admin.photos.editor;

/** How far one press of an arrow key goes, as a part of the picture. */
const KEY_STEP = 0.01;
const KEYS: Record<string, readonly [number, number]> = {
  ArrowLeft: [-KEY_STEP, 0],
  ArrowRight: [KEY_STEP, 0],
  ArrowUp: [0, -KEY_STEP],
  ArrowDown: [0, KEY_STEP],
};

const CORNERS: readonly { at: Handle; label: string }[] = [
  { at: [-1, -1], label: text.handles.topLeft },
  { at: [1, -1], label: text.handles.topRight },
  { at: [-1, 1], label: text.handles.bottomLeft },
  { at: [1, 1], label: text.handles.bottomRight },
];
const SIDES: readonly { at: Handle; label: string }[] = [
  { at: [0, -1], label: text.handles.top },
  { at: [0, 1], label: text.handles.bottom },
  { at: [-1, 0], label: text.handles.left },
  { at: [1, 0], label: text.handles.right },
];
const THIRDS = [1 / 3, 2 / 3];
/** Large enough for a thumb; only the dot in the middle is seen. */
const TOUCH_RADIUS = 22;
const DOT_RADIUS = 7;

const percent = (part: number) => `${part * 100}%`;

type Change = (
  from: Crop,
  handle: Handle | null,
  by: readonly [number, number],
) => void;

/** Something to drag, also with the arrow keys: the frame or a handle of it. */
function Grip({
  handle,
  crop,
  onChange,
  ...props
}: {
  /** `null` moves the whole frame. */
  handle: Handle | null;
  crop: Crop;
  onChange: Change;
} & Omit<React.ComponentProps<"g">, "onChange">) {
  /** Where a drag began. Counting from there, rounding errors do not add up. */
  const start = useRef<{ x: number; y: number; crop: Crop } | null>(null);
  return (
    <g
      role="button"
      tabIndex={0}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        start.current = { x: event.clientX, y: event.clientY, crop };
      }}
      onPointerMove={(event) => {
        const picture = event.currentTarget.ownerSVGElement;
        if (!start.current || !picture) return;
        const { width, height } = picture.getBoundingClientRect();
        const { x, y, crop: from } = start.current;
        onChange(from, handle, [
          (event.clientX - x) / width,
          (event.clientY - y) / height,
        ]);
      }}
      onLostPointerCapture={() => {
        start.current = null;
      }}
      onKeyDown={(event) => {
        const by = KEYS[event.key];
        if (!by) return;
        event.preventDefault();
        onChange(crop, handle, by);
      }}
      {...props}
    />
  );
}

/**
 * The part to keep, drawn over the whole picture: drag it, or its corners and
 * sides. An SVG, because its shapes take percentages as plain attributes.
 */
export function CropFrame({
  crop,
  shape,
  onChange,
}: {
  crop: Crop;
  /** Crop width divided by crop height as fractions, or `null` for free. */
  shape: number | null;
  onChange: (crop: Crop) => void;
}) {
  const change: Change = (from, handle, by) =>
    onChange(handle ? resizeCrop(from, handle, by, shape) : moveCrop(from, by));

  const { left, top, width, height } = crop;
  const [right, bottom] = [left + width, top + height];
  return (
    <svg
      data-testid="crop-frame"
      className="absolute inset-0 size-full touch-none overflow-visible select-none"
    >
      <g className="fill-black/60" aria-hidden="true">
        <rect width="100%" height={percent(top)} />
        <rect
          y={percent(bottom)}
          width="100%"
          height={percent(Math.max(0, 1 - bottom))}
        />
        <rect y={percent(top)} width={percent(left)} height={percent(height)} />
        <rect
          x={percent(right)}
          y={percent(top)}
          width={percent(Math.max(0, 1 - right))}
          height={percent(height)}
        />
      </g>
      <g className="stroke-white/40" aria-hidden="true">
        {THIRDS.map((third) => (
          <g key={third}>
            <line
              x1={percent(left + width * third)}
              x2={percent(left + width * third)}
              y1={percent(top)}
              y2={percent(bottom)}
            />
            <line
              x1={percent(left)}
              x2={percent(right)}
              y1={percent(top + height * third)}
              y2={percent(top + height * third)}
            />
          </g>
        ))}
      </g>
      <Grip
        handle={null}
        crop={crop}
        onChange={change}
        aria-label={text.area}
        className="group cursor-move outline-none"
      >
        <rect
          x={percent(left)}
          y={percent(top)}
          width={percent(width)}
          height={percent(height)}
          className="fill-transparent stroke-white stroke-2 group-focus-visible:stroke-primary"
        />
      </Grip>
      {/* A fixed shape leaves no choice for one side alone. */}
      {[...(shape === null ? SIDES : []), ...CORNERS].map(({ at, label }) => {
        const x = percent(left + (width * (at[0] + 1)) / 2);
        const y = percent(top + (height * (at[1] + 1)) / 2);
        return (
          <Grip
            key={label}
            handle={at}
            crop={crop}
            onChange={change}
            aria-label={label}
            className="group cursor-pointer outline-none"
          >
            <circle
              cx={x}
              cy={y}
              r={TOUCH_RADIUS}
              className="fill-transparent"
            />
            <circle
              cx={x}
              cy={y}
              r={DOT_RADIUS}
              className="fill-white stroke-black/50 group-focus-visible:fill-primary"
            />
          </Grip>
        );
      })}
    </svg>
  );
}
