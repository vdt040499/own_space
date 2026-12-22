"use client";

import { useCallback, useState } from "react";
import { Button } from "@/components/ui/button";
import { imageUrl } from "@/lib/image-url";
import { messages } from "@/messages/vi";

type ReaderPageImageProps = {
  /** 0-based index in the chapter; the preload observer reads it. */
  index: number;
  position: number;
  imageKey: string;
  width: number;
  height: number;
  /** Load now instead of waiting until the page scrolls near. */
  eager: boolean;
  /** The very first page: the browser should fetch it before anything else. */
  priority: boolean;
};

/**
 * One page. An empty SVG with the page's own aspect ratio reserves the exact
 * space before the file arrives (and while it is failing), and the image sits
 * on top, so loading can never move the pages below.
 */
export function ReaderPageImage({
  index,
  position,
  imageKey,
  width,
  height,
  eager,
  priority,
}: ReaderPageImageProps) {
  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState(false);

  const base = imageUrl(imageKey);
  // A new query string makes the browser ask again instead of reusing the failure.
  const src = attempt === 0 ? base : `${base}?retry=${attempt}`;

  // The server-rendered <img> may fail before React attaches onError, so look
  // at its state once it is attached.
  const markIfAlreadyBroken = useCallback((img: HTMLImageElement | null) => {
    if (img && img.complete && img.naturalWidth === 0) setFailed(true);
  }, []);

  return (
    <div
      id={`page-${position}`}
      data-index={index}
      data-testid="reader-page"
      className="relative bg-card"
    >
      <svg
        aria-hidden="true"
        viewBox={`0 0 ${width} ${height}`}
        className="block h-auto w-full"
      />
      {failed ? (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-4 text-center text-sm text-muted-foreground">
          <p>{messages.reader.imageFailed}</p>
          <Button
            type="button"
            variant="secondary"
            onClick={(event) => {
              // Do not let the tap also toggle the reader bars.
              event.stopPropagation();
              setFailed(false);
              setAttempt((n) => n + 1);
            }}
          >
            {messages.reader.retry}
          </Button>
        </div>
      ) : (
        // A plain <img>: the reader must control lazy loading, priority and
        // retries itself, and the files are already-sized WebP from the CDN.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          key={attempt}
          ref={markIfAlreadyBroken}
          src={src}
          alt={`${messages.reader.page} ${position}`}
          width={width}
          height={height}
          loading={eager ? "eager" : "lazy"}
          fetchPriority={priority ? "high" : undefined}
          decoding="async"
          onError={() => setFailed(true)}
          className="absolute inset-0 size-full"
        />
      )}
    </div>
  );
}
