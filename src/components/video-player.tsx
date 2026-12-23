"use client";

import { useLayoutEffect, useRef } from "react";

/**
 * The provider's player. The URL is signed and expires, so never cache it.
 *
 * The frame is created by hand so it can be removed when the page is hidden:
 * Next keeps previous pages alive in the DOM, and a hidden video keeps playing.
 */
export function VideoPlayer({ src, title }: { src: string; title: string }) {
  const box = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const frame = document.createElement("iframe");
    frame.title = title;
    frame.allow = "autoplay; encrypted-media; picture-in-picture; fullscreen";
    frame.allowFullscreen = true;
    // Bunny's "allowed domains" check reads the Referer of this request.
    frame.referrerPolicy = "strict-origin-when-cross-origin";
    frame.className = "size-full";
    frame.src = src;
    box.current?.append(frame);
    return () => frame.remove();
  }, [src, title]);

  return (
    <div
      ref={box}
      className="aspect-video w-full overflow-hidden rounded-md bg-black"
    />
  );
}
