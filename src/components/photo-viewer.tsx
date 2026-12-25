"use client";

import { useMemo } from "react";
import Lightbox from "yet-another-react-lightbox";
import Counter from "yet-another-react-lightbox/plugins/counter";
import Zoom from "yet-another-react-lightbox/plugins/zoom";
import "yet-another-react-lightbox/styles.css";
import "yet-another-react-lightbox/plugins/counter.css";
import type { AlbumPhoto } from "@/lib/catalog-schemas";
import { titleImageUrl } from "@/lib/image-url";
import { messages } from "@/messages/en";

const text = messages.album.viewer;

const LABELS = {
  Previous: text.previous,
  Next: text.next,
  Close: text.close,
  "Zoom in": text.zoomIn,
  "Zoom out": text.zoomOut,
  "{index} of {total}": text.position,
};

const PLUGINS = [Counter, Zoom];

/** Each neighbour is a large file; one on each side is enough to swipe. */
const CAROUSEL = { finite: true, preload: 1, padding: 0 } as const;
const CONTROLLER = { closeOnPullDown: true, closeOnBackdropClick: true };
/** Phones have dense screens: allow zooming past one photo pixel per dot. */
const ZOOM = { maxZoomPixelRatio: 2 };

const noButton = () => null;

/**
 * One photo at a time over the whole screen, with swipe, arrow keys and zoom.
 * Loaded on demand by the gallery, which decides what is open.
 */
export function PhotoViewer({
  albumName,
  photos,
  ownerOnly,
  index,
  onShow,
  onClose,
}: {
  albumName: string;
  photos: readonly AlbumPhoto[];
  ownerOnly: boolean;
  /** The open photo, from 0, or `null` when closed. */
  index: number | null;
  onShow: (index: number) => void;
  onClose: () => void;
}) {
  // The library restarts when it gets a new array, so keep the same one.
  const slides = useMemo(
    () =>
      photos.map(({ imageKey, width, height }, i) => ({
        src: titleImageUrl({ ownerOnly }, imageKey),
        alt: `${albumName}, ${messages.album.photo} ${i + 1}`,
        width,
        height,
      })),
    [albumName, photos, ownerOnly],
  );
  const single = photos.length === 1;

  return (
    <Lightbox
      open={index !== null}
      index={index ?? 0}
      slides={slides}
      close={onClose}
      on={{ view: ({ index: shown }) => onShow(shown) }}
      plugins={PLUGINS}
      labels={{ ...LABELS, Lightbox: albumName, "Photo gallery": albumName }}
      carousel={CAROUSEL}
      controller={CONTROLLER}
      zoom={ZOOM}
      render={
        single ? { buttonPrev: noButton, buttonNext: noButton } : undefined
      }
    />
  );
}
