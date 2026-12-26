"use client";

import { useId, type RefObject, type SyntheticEvent } from "react";
import { EmptyState } from "@/components/empty-state";
import { Button } from "@/components/ui/button";
import { countLabel } from "@/lib/count-label";
import { MAX_PHOTOS_PER_ALBUM } from "@/lib/image-limits";
import type { AlbumChoice } from "@/lib/photo-review";
import { messages } from "@/messages/en";
import { StatusBadge } from "./status-badge";

const text = messages.admin.photos.review;

/** Presses and keys in here must not reach the viewer behind the list. */
const stop = (event: SyntheticEvent) => event.stopPropagation();

/**
 * Asks which album a photo goes to. A native dialog, because it always lies
 * above the full-screen viewer, keeps the focus and closes with Escape.
 */
export function AlbumPicker({
  ref,
  albums,
  ownerOnly,
  onPick,
}: {
  /** Open it with `showModal()`. */
  ref: RefObject<HTMLDialogElement | null>;
  albums: readonly AlbumChoice[];
  /** The photo is in an album that only the ADMIN sees. */
  ownerOnly: boolean;
  onPick: (album: AlbumChoice) => void;
}) {
  const headingId = useId();
  const close = () => ref.current?.close();

  return (
    <dialog
      ref={ref}
      aria-labelledby={headingId}
      onPointerDown={stop}
      onKeyDown={stop}
      onWheel={stop}
      onClick={(event) => {
        // The dialog itself is only hit outside its content.
        if (event.target === event.currentTarget) close();
      }}
      className="mt-auto max-h-[75dvh] w-full max-w-none overflow-hidden rounded-t-xl border border-border bg-popover text-popover-foreground backdrop:bg-black/60 sm:m-auto sm:max-w-md sm:rounded-xl"
    >
      <div className="flex max-h-[75dvh] flex-col">
        <h2 id={headingId} className="p-4 font-heading text-base font-medium">
          {text.choose}
        </h2>
        {ownerOnly ? (
          <p className="px-4 pb-4 text-sm text-muted-foreground">
            {text.onlyMeHint}
          </p>
        ) : null}
        {albums.length === 0 ? (
          <EmptyState message={text.noOtherAlbum} />
        ) : (
          <ul className="min-h-0 divide-y divide-border overflow-y-auto overscroll-contain border-y border-border">
            {albums.map((album) => {
              const full = album.photoCount >= MAX_PHOTOS_PER_ALBUM;
              return (
                <li key={album.id}>
                  <button
                    type="button"
                    disabled={full}
                    onClick={() => {
                      if (
                        album.published &&
                        !window.confirm(text.confirmPublished)
                      ) {
                        return;
                      }
                      close();
                      onPick(album);
                    }}
                    className="flex min-h-14 w-full items-center gap-3 px-4 py-2 text-left -outline-offset-2 hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">
                        {album.name}
                      </span>
                      <span className="block text-xs text-muted-foreground">
                        {countLabel(
                          album.photoCount,
                          messages.title.photoCount,
                        )}
                        {full ? ` · ${text.full}` : null}
                      </span>
                    </span>
                    <StatusBadge
                      status={album.published ? "PUBLISHED" : "DRAFT"}
                    />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        <Button
          type="button"
          variant="ghost"
          size="lg"
          onClick={close}
          className="m-2"
        >
          {text.cancel}
        </Button>
      </div>
    </dialog>
  );
}
