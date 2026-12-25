"use client";

import dynamic from "next/dynamic";
import { useOpenPhoto } from "@/components/use-open-photo";
import type { AlbumPhoto } from "@/lib/catalog-schemas";
import { imageUrl } from "@/lib/image-url";
import { photoHash } from "@/lib/photo-hash";
import { photoRatioClass } from "@/lib/photo-ratio";
import { cn } from "@/lib/utils";
import { messages } from "@/messages/en";

const PhotoViewer = dynamic(
  () => import("./photo-viewer").then((module) => module.PhotoViewer),
  { ssr: false },
);

/** Photos likely on screen first; the rest load while scrolling. */
const EAGER_PHOTOS = 6;

/**
 * Rows with straight edges and whole photos. Every photo starts `--row` tall
 * and as wide as its ratio needs; what is left of a row is shared out in the
 * same proportion, so all photos in it stay equally tall. The empty item at
 * the end takes the space of the last row, which keeps its natural height.
 */
const ROWS_CLASS =
  "flex flex-wrap gap-1 [--row:7rem] after:h-0 after:grow-[9999] after:content-[''] md:gap-1.5 md:[--row:11rem] lg:[--row:14rem]";
const PHOTO_CLASS =
  "aspect-(--ratio) min-w-0 grow-(--ratio) basis-[calc(var(--ratio)*var(--row))]";

/**
 * The photos of an album. Each is a real link to its own address, which the
 * full-screen viewer opens from.
 */
export function PhotoGallery({
  albumName,
  photos,
}: {
  albumName: string;
  photos: readonly AlbumPhoto[];
}) {
  const { index, open, show, close } = useOpenPhoto(photos.length);

  return (
    <>
      <ul aria-label={messages.album.photos} className={ROWS_CLASS}>
        {photos.map(({ id, thumbKey, width, height }, i) => (
          <li
            key={id}
            className={cn(photoRatioClass(width, height), PHOTO_CLASS)}
          >
            <a
              href={photoHash(i)}
              aria-label={`${messages.album.photo} ${i + 1}`}
              onClick={(event) => {
                // Leave "open in a new tab" to the browser.
                if (event.metaKey || event.ctrlKey || event.shiftKey) return;
                event.preventDefault();
                open(i);
              }}
              className="group block size-full overflow-hidden rounded-sm bg-card -outline-offset-2"
            >
              {/* Already sized for this grid; see TitleCover. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={imageUrl(thumbKey)}
                alt=""
                width={width}
                height={height}
                loading={i < EAGER_PHOTOS ? "eager" : "lazy"}
                decoding="async"
                className="size-full object-cover transition-opacity group-hover:opacity-85 motion-reduce:transition-none"
              />
            </a>
          </li>
        ))}
      </ul>
      <PhotoViewer
        albumName={albumName}
        photos={photos}
        index={index}
        onShow={show}
        onClose={close}
      />
    </>
  );
}
