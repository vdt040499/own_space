"use client";

import dynamic from "next/dynamic";
import {
  FolderInput,
  SlidersHorizontal,
  Star,
  Trash2,
  type LucideIcon,
} from "lucide-react";
import { useMemo, useRef, type ReactNode, type SyntheticEvent } from "react";
import type { AlbumPhoto } from "@/lib/catalog-schemas";
import type { AlbumChoice } from "@/lib/photo-review";
import { cn } from "@/lib/utils";
import { messages } from "@/messages/en";
import { AlbumPicker } from "./album-picker";
import type { ManagedPhoto } from "./photo-manager";

const PhotoViewer = dynamic(
  () => import("@/components/photo-viewer").then((m) => m.PhotoViewer),
  { ssr: false },
);

const text = messages.admin.photos;

/** The viewer listens around the bar and would take a press for a swipe. */
const stop = (event: SyntheticEvent) => event.stopPropagation();

function BarButton({
  Icon,
  label,
  iconClass,
  ...props
}: {
  Icon: LucideIcon;
  label: string;
  iconClass?: string;
} & React.ComponentProps<"button">) {
  return (
    <button
      type="button"
      className="flex h-16 min-w-0 flex-1 flex-col items-center justify-center gap-1 text-xs text-white/85 -outline-offset-2 hover:text-white focus-visible:outline-2 focus-visible:outline-ring"
      {...props}
    >
      <Icon className={cn("size-5", iconClass)} aria-hidden="true" />
      {label}
    </button>
  );
}

/**
 * The album's processed photos one at a time over the whole screen, with
 * buttons for what the owner may want to change. `PhotoManager` decides which
 * photo is open and makes the changes.
 */
export function PhotoReview({
  slug,
  albumName,
  ownerOnly,
  photos,
  openTile,
  albums,
  message,
  onShow,
  onClose,
  onMove,
  onCover,
  onDelete,
  onEdit,
}: {
  /** For the names of downloaded photos. */
  slug: string;
  albumName: string;
  ownerOnly: boolean;
  /** Every tile, also those that cannot be opened. */
  photos: readonly ManagedPhoto[];
  /** The open tile, from 0, or `null`. */
  openTile: number | null;
  /** Where a photo can go, best guess first. */
  albums: readonly AlbumChoice[];
  /** Shown above the buttons. */
  message: ReactNode;
  onShow: (tile: number) => void;
  onClose: () => void;
  onMove: (tile: number, album: AlbumChoice) => void;
  onCover: (tile: number) => void;
  onDelete: (tile: number) => void;
  onEdit: (tile: number) => void;
}) {
  const picker = useRef<HTMLDialogElement>(null);
  // A new array cuts off the viewer's slide animation, and this renders again
  // with every photo shown. So it gets a new one only when the files change.
  const content = JSON.stringify(photos.flatMap(({ file }) => file ?? []));
  const files = useMemo(() => JSON.parse(content) as AlbumPhoto[], [content]);
  const tiles = photos.flatMap(({ file }, tile) => (file ? [tile] : []));
  const slide = openTile === null ? -1 : tiles.indexOf(openTile);
  const tile = slide >= 0 ? openTile : null;
  const isCover = tile !== null && photos[tile]!.isCover;

  return (
    <PhotoViewer
      albumName={albumName}
      ownerOnly={ownerOnly}
      downloadSlug={slug}
      photos={files}
      index={tile === null ? null : slide}
      onShow={(shown) => {
        const next = tiles[shown];
        if (next !== undefined) onShow(next);
      }}
      onClose={onClose}
      controls={
        tile === null ? null : (
          <div
            onPointerDown={stop}
            onWheel={stop}
            className="absolute inset-x-0 bottom-0 bg-black/85"
          >
            <div className="absolute inset-x-0 bottom-full flex justify-center p-2 empty:hidden *:rounded-md *:bg-black/85 *:px-3 *:py-2">
              {message}
            </div>
            <div
              role="group"
              aria-label={text.review.actions}
              className="mx-auto flex max-w-md"
            >
              <BarButton
                Icon={SlidersHorizontal}
                label={text.editor.edit}
                onClick={() => onEdit(tile)}
              />
              <BarButton
                Icon={FolderInput}
                label={text.review.move}
                onClick={() => picker.current?.showModal()}
              />
              <BarButton
                Icon={Star}
                iconClass={isCover ? "fill-primary text-primary" : undefined}
                label={text.useAsCover}
                aria-pressed={isCover}
                onClick={() => onCover(tile)}
              />
              <BarButton
                Icon={Trash2}
                label={text.delete}
                onClick={() => onDelete(tile)}
              />
            </div>
            <AlbumPicker
              ref={picker}
              albums={albums}
              ownerOnly={ownerOnly}
              onPick={(album) => onMove(tile, album)}
            />
          </div>
        )
      }
    />
  );
}
