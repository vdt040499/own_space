"use client";

import { useMemo, type ReactNode } from "react";
import Lightbox from "yet-another-react-lightbox";
import Counter from "yet-another-react-lightbox/plugins/counter";
import Download from "yet-another-react-lightbox/plugins/download";
import Zoom from "yet-another-react-lightbox/plugins/zoom";
import "yet-another-react-lightbox/styles.css";
import "yet-another-react-lightbox/plugins/counter.css";
import type { AlbumPhoto } from "@/lib/catalog-schemas";
import { photoFileName } from "@/lib/download-names";
import { titleImageUrl } from "@/lib/image-url";
import { routes } from "@/lib/routes";
import { messages } from "@/messages/en";

const text = messages.album.viewer;

const LABELS = {
  Previous: text.previous,
  Next: text.next,
  Close: text.close,
  "Zoom in": text.zoomIn,
  "Zoom out": text.zoomOut,
  Download: text.download,
  "{index} of {total}": text.position,
};

const PLUGINS = [Counter, Zoom];
const PLUGINS_WITH_DOWNLOAD = [Counter, Download, Zoom];

/** Each neighbour is a large file; one on each side is enough to swipe. */
const CAROUSEL = { finite: true, preload: 1, padding: 0 } as const;
const CONTROLLER = { closeOnPullDown: true, closeOnBackdropClick: true };
/** Phones have dense screens: allow zooming past one photo pixel per dot. */
const ZOOM = { maxZoomPixelRatio: 2 };

const noButton = () => null;

/**
 * Height of the controls. The photo ends above them. Raw, because Tailwind
 * reads a plain underscore as a space.
 */
const CONTROLS_CLASS = String.raw`[&_.yarl\_\_slide]:pb-16!`;

/**
 * One photo at a time over the whole screen, with swipe, arrow keys and zoom.
 * Loaded on demand by the gallery, which decides what is open.
 */
export function PhotoViewer({
  albumName,
  photos,
  ownerOnly,
  downloadSlug,
  index,
  onShow,
  onClose,
  controls,
}: {
  albumName: string;
  photos: readonly AlbumPhoto[];
  ownerOnly: boolean;
  /** The album's slug when this account may download; otherwise no button. */
  downloadSlug?: string;
  /** The open photo, from 0, or `null` when closed. */
  index: number | null;
  onShow: (index: number) => void;
  onClose: () => void;
  /** Buttons over the bottom edge, 4rem high. Readers have none. */
  controls?: ReactNode;
}) {
  // The library restarts when it gets a new array, so keep the same one.
  const slides = useMemo(
    () =>
      photos.map(({ id, imageKey, width, height }, i) => ({
        src: titleImageUrl({ ownerOnly }, imageKey),
        alt: `${albumName}, ${messages.album.photo} ${i + 1}`,
        width,
        height,
        ...(downloadSlug
          ? {
              download: {
                url: routes.downloads.photo(id),
                filename: photoFileName(downloadSlug, i + 1),
              },
            }
          : {}),
      })),
    [albumName, photos, ownerOnly, downloadSlug],
  );
  const single = photos.length === 1;

  return (
    <Lightbox
      open={index !== null}
      index={index ?? 0}
      slides={slides}
      close={onClose}
      on={{ view: ({ index: shown }) => onShow(shown) }}
      plugins={downloadSlug ? PLUGINS_WITH_DOWNLOAD : PLUGINS}
      labels={{ ...LABELS, Lightbox: albumName, "Photo gallery": albumName }}
      carousel={CAROUSEL}
      controller={CONTROLLER}
      zoom={ZOOM}
      className={controls ? CONTROLS_CLASS : undefined}
      render={{
        ...(single ? { buttonPrev: noButton, buttonNext: noButton } : {}),
        ...(controls ? { controls: () => controls } : {}),
      }}
    />
  );
}
