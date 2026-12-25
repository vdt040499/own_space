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
import { ERROR_CLASS } from "@/components/form-styles";
import { Button } from "@/components/ui/button";
import type { ActionResult } from "@/lib/action-result";
import { moveItem } from "@/lib/page-order";
import type { ProcessingErrorCode } from "@/lib/processing-error";
import { cn } from "@/lib/utils";
import { messages } from "@/messages/en";

type Action = (input: unknown) => Promise<ActionResult<unknown>>;

export type ManagedPhoto = {
  id: string;
  /** Public URL of the small file, once processed. */
  thumbUrl: string | null;
  isCover: boolean;
  /** Set when processing failed. */
  error: ProcessingErrorCode | null;
  /** True when the original of a failed photo is still there. */
  canRetry: boolean;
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
  photos,
  reorderAction,
  coverAction,
  deleteAction,
  retryAction,
}: {
  titleId: string;
  photos: ManagedPhoto[];
  reorderAction: Action;
  coverAction: Action;
  deleteAction: Action;
  retryAction: Action;
}) {
  const [shown, setShown] = useOptimistic(photos);
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();
  const dragged = useRef<string | null>(null);

  // Moving a tile takes it out of the page for a moment, which drops the
  // focus. Give it back, so a keyboard can move a photo several places.
  const pressed = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    pressed.current?.focus();
    pressed.current = null;
  }, [shown]);

  /** Shows `next` right away, then saves. */
  function save(next: ManagedPhoto[], action: Action, input: unknown): void {
    setError(null);
    startTransition(async () => {
      setShown(next);
      const result = await action(input).catch(() => null);
      if (!result?.ok) {
        setError(messages.admin.errors[result?.error ?? "unexpected"]);
      }
    });
  }

  function move(from: number, to: number): void {
    const next = moveItem(shown, from, to);
    if (next === shown) return;
    save(next, reorderAction, { titleId, ids: next.map(({ id }) => id) });
  }

  if (shown.length === 0) return <EmptyState message={text.empty} />;

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-muted-foreground">{text.orderHint}</p>
      {error ? (
        <p role="alert" className={ERROR_CLASS}>
          {error}
        </p>
      ) : null}
      <ol
        aria-label={text.list}
        className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4"
      >
        {shown.map((photo, index) => {
          const { id, thumbUrl, isCover } = photo;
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
                const from = shown.findIndex((p) => p.id === dragged.current);
                dragged.current = null;
                if (from >= 0) move(from, index);
              }}
              className={cn(
                "flex min-w-0 cursor-grab flex-col overflow-hidden rounded-md border bg-background active:cursor-grabbing",
                isCover ? "border-primary" : "border-border",
              )}
            >
              <div className="relative flex aspect-[4/3] items-center justify-center">
                {thumbUrl ? (
                  // Out of the flow, or a portrait photo would stretch the box.
                  // Already a small file on the CDN; see TitleCover.
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={thumbUrl}
                    alt={name}
                    loading="lazy"
                    decoding="async"
                    draggable={false}
                    className="absolute inset-0 size-full object-contain p-1"
                  />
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
                <span className="absolute top-1.5 left-1.5 flex gap-1 text-[11px] leading-4 font-medium">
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
                  iconClass={isCover ? "fill-primary text-primary" : undefined}
                  label={`${text.useAsCover}: ${name}`}
                  aria-pressed={isCover}
                  disabled={!thumbUrl}
                  onClick={() =>
                    save(
                      shown.map((p) => ({ ...p, isCover: p.id === id })),
                      coverAction,
                      { id },
                    )
                  }
                />
                <TileButton
                  Icon={Trash2}
                  label={`${text.delete}: ${name}`}
                  onClick={() => {
                    if (!window.confirm(text.confirmDelete)) return;
                    save(
                      shown.filter((p) => p.id !== id),
                      deleteAction,
                      { id },
                    );
                  }}
                />
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
