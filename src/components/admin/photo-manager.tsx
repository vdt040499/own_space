"use client";

import {
  ArrowLeft,
  ArrowRight,
  Loader2,
  Star,
  Trash2,
  type LucideIcon,
} from "lucide-react";
import {
  useLayoutEffect,
  useOptimistic,
  useRef,
  useState,
  useTransition,
} from "react";
import { EmptyState } from "@/components/empty-state";
import { Button } from "@/components/ui/button";
import { useOpenPhoto } from "@/components/use-open-photo";
import type { ActionResult } from "@/lib/action-result";
import type { AlbumPhoto } from "@/lib/catalog-schemas";
import { titleImageUrl } from "@/lib/image-url";
import type { PhotoEdit } from "@/lib/photo-edit";
import { moveItem } from "@/lib/page-order";
import { photoHash } from "@/lib/photo-hash";
import { tileAfterRemoval, type AlbumChoice } from "@/lib/photo-review";
import type { ProcessingErrorCode } from "@/lib/processing-error";
import { cn } from "@/lib/utils";
import { messages } from "@/messages/en";
import { PhotoEditor } from "./photo-editor";
import { PhotoMessage } from "./photo-message";
import { PhotoReview } from "./photo-review";

type Action = (input: unknown) => Promise<ActionResult<unknown>>;

export type ManagedPhoto = {
  id: string;
  /** The files to show, once processed. */
  file: AlbumPhoto | null;
  isCover: boolean;
  /** Set when processing failed. */
  error: ProcessingErrorCode | null;
  /** True when the original of a failed photo is still there. */
  canRetry: boolean;
  /** How it is edited now, or `null`. */
  edit: PhotoEdit | null;
};

const text = messages.admin.photos;

function TileButton({
  Icon,
  label,
  iconClass,
  ...props
}: {
  Icon: LucideIcon;
  label: string;
  iconClass?: string;
} & React.ComponentProps<typeof Button>) {
  return (
    <Button
      type="button"
      variant="ghost"
      aria-label={label}
      title={label}
      className="h-9 min-w-0 flex-1 px-0"
      {...props}
    >
      <Icon className={iconClass} aria-hidden="true" />
    </Button>
  );
}

/**
 * The photos of an album as tiles the admin can drag or move with buttons,
 * delete, retry, or make the cover. Changes show at once and are saved in the
 * background; if saving fails, the tiles go back and the reason is shown.
 */
export function PhotoManager({
  titleId,
  slug,
  albumName,
  ownerOnly,
  photos,
  albums,
  reorderAction,
  coverAction,
  deleteAction,
  moveAction,
  editAction,
  retryAction,
}: {
  titleId: string;
  /** For the names of downloaded photos. */
  slug: string;
  albumName: string;
  /** The images are private, and so are the albums a photo can go to. */
  ownerOnly: boolean;
  photos: ManagedPhoto[];
  /** The albums a photo can go to. */
  albums: AlbumChoice[];
  reorderAction: Action;
  coverAction: Action;
  deleteAction: Action;
  moveAction: Action;
  editAction: Action;
  retryAction: Action;
}) {
  const [shown, setShown] = useOptimistic(photos);
  const [error, setError] = useState<string | null>(null);
  const [moved, setMoved] = useState<AlbumChoice | null>(null);
  const [, startTransition] = useTransition();
  const { index: openTile, open, show, close } = useOpenPhoto(shown.length);
  const dragged = useRef<string | null>(null);

  // Moving a tile takes it out of the page for a moment, which drops the
  // focus. Give it back, so a keyboard can move a photo several places.
  const pressed = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    pressed.current?.focus();
    pressed.current = null;
  }, [shown]);

  /** Shows `next` right away, then saves. */
  function save(
    next: ManagedPhoto[],
    action: Action,
    input: unknown,
    onSaved?: () => void,
  ): void {
    setError(null);
    setMoved(null);
    startTransition(async () => {
      setShown(next);
      const result = await action(input).catch(() => null);
      if (result?.ok) onSaved?.();
      else setError(messages.admin.errors[result?.error ?? "unexpected"]);
    });
  }

  function move(from: number, to: number): void {
    const next = moveItem(shown, from, to);
    if (next === shown) return;
    save(next, reorderAction, { titleId, ids: next.map(({ id }) => id) });
  }

  function chooseCover(tile: number): void {
    const { id } = shown[tile]!;
    const next = shown.map((p) => ({ ...p, isCover: p.id === id }));
    save(next, coverAction, { id });
  }

  /** Goes on to another photo. The last message would cover part of it. */
  function showTile(tile: number): void {
    if (tile !== openTile) setMoved(null);
    show(tile);
  }

  /** Takes a photo out of the album; an open viewer goes on to the next one. */
  function takeOut(
    tile: number,
    action: Action,
    input: unknown,
    onSaved?: () => void,
  ): void {
    const next = shown.filter((_, i) => i !== tile);
    if (openTile !== null) {
      const viewable = next.map(({ file }) => file !== null);
      const following = tileAfterRemoval(viewable, tile);
      if (following === null) close();
      else show(following);
    }
    save(next, action, input, onSaved);
  }

  function remove(tile: number): void {
    if (!window.confirm(text.confirmDelete)) return;
    takeOut(tile, deleteAction, { id: shown[tile]!.id });
  }

  /** The album chosen last comes first: wrong photos often share one album. */
  const [lastAlbumId, setLastAlbumId] = useState<string | null>(null);
  const choices = [
    ...albums.filter(({ id }) => id === lastAlbumId),
    ...albums.filter(({ id }) => id !== lastAlbumId),
  ];

  function moveToAlbum(tile: number, album: AlbumChoice): void {
    const input = { id: shown[tile]!.id, titleId: album.id };
    takeOut(tile, moveAction, input, () => {
      setLastAlbumId(album.id);
      setMoved(album);
    });
  }

  /** By id: tiles may move while the editor is open. */
  const [editingId, setEditingId] = useState<string | null>(null);
  const editing = shown.find(({ id }) => id === editingId);

  const message = <PhotoMessage error={error} moved={moved} />;

  return (
    <div className="flex flex-col gap-3">
      {message}
      {shown.length === 0 ? (
        <EmptyState message={text.empty} />
      ) : (
        <>
          <p className="text-sm text-muted-foreground">{text.orderHint}</p>
          <ol
            aria-label={text.list}
            className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4"
          >
            {shown.map((photo, index) => {
              const { id, file, isCover } = photo;
              const name = `${messages.album.photo} ${index + 1}`;
              return (
                <li
                  key={id}
                  data-testid="photo-tile"
                  draggable
                  onDragStart={() => (dragged.current = id)}
                  onDragOver={(event) => event.preventDefault()}
                  onDrop={(event) => {
                    event.preventDefault();
                    const from = shown.findIndex(
                      (p) => p.id === dragged.current,
                    );
                    dragged.current = null;
                    if (from >= 0) move(from, index);
                  }}
                  className={cn(
                    "flex min-w-0 cursor-grab flex-col overflow-hidden rounded-md border bg-background active:cursor-grabbing",
                    isCover ? "border-primary" : "border-border",
                  )}
                >
                  <div className="relative flex aspect-[4/3] items-center justify-center">
                    {file ? (
                      <a
                        href={photoHash(index)}
                        draggable={false}
                        aria-label={`${text.open}: ${name}`}
                        onClick={(event) => {
                          // Leave "open in a new tab" to the browser.
                          if (
                            event.metaKey ||
                            event.ctrlKey ||
                            event.shiftKey
                          ) {
                            return;
                          }
                          event.preventDefault();
                          open(index);
                        }}
                        className="absolute inset-0 -outline-offset-2"
                      >
                        {/* Out of the flow, or a portrait photo would stretch the
                        box. Already a small file on the CDN; see TitleCover. */}
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={titleImageUrl({ ownerOnly }, file.thumbKey)}
                          alt=""
                          loading="lazy"
                          decoding="async"
                          draggable={false}
                          className="size-full object-contain p-1"
                        />
                      </a>
                    ) : photo.error ? (
                      <div className="flex max-h-full flex-col items-center gap-1 overflow-y-auto px-2 pt-6 pb-1 text-center">
                        <p className="text-xs text-destructive">
                          {messages.admin.processingErrors[photo.error]}
                        </p>
                        {photo.canRetry ? (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => save(shown, retryAction, { id })}
                          >
                            {text.retry}
                          </Button>
                        ) : null}
                      </div>
                    ) : (
                      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                        <Loader2
                          className="size-4 animate-spin motion-reduce:animate-none"
                          aria-hidden="true"
                        />
                        {text.processing}
                      </p>
                    )}
                    <span className="pointer-events-none absolute top-1.5 left-1.5 flex gap-1 text-[11px] leading-4 font-medium">
                      <span className="rounded-sm bg-black/80 px-1.5 py-0.5 text-white tabular-nums">
                        {index + 1}
                      </span>
                      {isCover ? (
                        <span className="rounded-sm bg-primary px-1.5 py-0.5 text-primary-foreground">
                          {text.cover}
                        </span>
                      ) : null}
                    </span>
                  </div>
                  <div className="flex border-t border-border">
                    <TileButton
                      Icon={ArrowLeft}
                      label={`${text.moveEarlier}: ${name}`}
                      disabled={index === 0}
                      onClick={(event) => {
                        pressed.current = event.currentTarget;
                        move(index, index - 1);
                      }}
                    />
                    <TileButton
                      Icon={ArrowRight}
                      label={`${text.moveLater}: ${name}`}
                      disabled={index === shown.length - 1}
                      onClick={(event) => {
                        pressed.current = event.currentTarget;
                        move(index, index + 1);
                      }}
                    />
                    <TileButton
                      Icon={Star}
                      iconClass={
                        isCover ? "fill-primary text-primary" : undefined
                      }
                      label={`${text.useAsCover}: ${name}`}
                      aria-pressed={isCover}
                      disabled={!file}
                      onClick={() => chooseCover(index)}
                    />
                    <TileButton
                      Icon={Trash2}
                      label={`${text.delete}: ${name}`}
                      onClick={() => remove(index)}
                    />
                  </div>
                </li>
              );
            })}
          </ol>
        </>
      )}
      <PhotoReview
        slug={slug}
        albumName={albumName}
        ownerOnly={ownerOnly}
        photos={shown}
        openTile={openTile}
        albums={choices}
        message={message}
        onShow={showTile}
        onClose={close}
        onMove={moveToAlbum}
        onCover={chooseCover}
        onDelete={remove}
        onEdit={(tile) => {
          setError(null);
          setMoved(null);
          setEditingId(shown[tile]!.id);
        }}
      />
      {editing ? (
        <PhotoEditor
          key={editing.id}
          photoId={editing.id}
          saved={editing.edit}
          onSave={(edit) => editAction({ id: editing.id, edit })}
          onClosed={() => setEditingId(null)}
        />
      ) : null}
    </div>
  );
}
