/**
 * Framing a cover: which part of a picture shows in a frame of another shape.
 * Shapes are width divided by height. Positions and sizes are fractions of the
 * whole picture, so they mean the same for the browser's copy and the original.
 */

/** The part of a picture to keep, from its top left corner. */
export type Crop = { left: number; top: number; width: number; height: number };

/** `x` and `y` are the point of the picture in the middle of the frame. */
export type Framing = { x: number; y: number; zoom: number };

/** The whole frame filled, cut evenly on both sides. */
export const START: Framing = { x: 0.5, y: 0.5, zoom: 1 };
export const MAX_ZOOM = 4;

/** How much of the picture fits in the frame, from 0 to 1 each way. */
function visible(zoom: number, image: number, frame: number) {
  return {
    width: Math.min(1, frame / image) / zoom,
    height: Math.min(1, image / frame) / zoom,
  };
}

/** Keeps the middle so far from the edge that `size` around it fits. */
const inside = (middle: number, size: number) =>
  Math.min(Math.max(middle, size / 2), 1 - size / 2);

function fitted(framing: Framing, image: number, frame: number): Framing {
  const { width, height } = visible(framing.zoom, image, frame);
  return {
    zoom: framing.zoom,
    x: inside(framing.x, width),
    y: inside(framing.y, height),
  };
}

export function cropOf(framing: Framing, image: number, frame: number): Crop {
  const { width, height } = visible(framing.zoom, image, frame);
  return {
    left: framing.x - width / 2,
    top: framing.y - height / 2,
    width,
    height,
  };
}

/** @param by - How far the picture was dragged, in widths and heights of the frame. */
export function moveBy(
  framing: Framing,
  [right, down]: readonly [number, number],
  image: number,
  frame: number,
): Framing {
  const { width, height } = visible(framing.zoom, image, frame);
  return fitted(
    {
      zoom: framing.zoom,
      x: framing.x - right * width,
      y: framing.y - down * height,
    },
    image,
    frame,
  );
}

export const zoomTo = (
  framing: Framing,
  zoom: number,
  image: number,
  frame: number,
): Framing => fitted({ ...framing, zoom }, image, frame);
