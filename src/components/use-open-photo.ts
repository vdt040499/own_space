"use client";

import { useCallback, useSyncExternalStore } from "react";
import { photoHash, photoIndexFromHash } from "@/lib/photo-hash";

/**
 * Marks a history entry that this page added for an open photo, so closing can
 * go back over it. An address opened directly has no such entry. It is kept in
 * the history itself, so it survives a reload.
 */
const ADDED_HERE = "photoAddedHere";

/** `pushState` and `replaceState` fire no event, so this page tells itself. */
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());

function subscribe(onChange: () => void): () => void {
  listeners.add(onChange);
  window.addEventListener("popstate", onChange);
  window.addEventListener("hashchange", onChange);
  return () => {
    listeners.delete(onChange);
    window.removeEventListener("popstate", onChange);
    window.removeEventListener("hashchange", onChange);
  };
}

const wasAddedHere = (): boolean =>
  Boolean(
    (window.history.state as Record<string, unknown> | null)?.[ADDED_HERE],
  );

/**
 * Which photo of an album is open, kept in the address as `#photo-5`. Opening
 * adds one history entry and moving between photos changes it, so the phone's
 * Back button always closes the photo and stays in the album.
 *
 * @param count - Photos in the album; other numbers in the address are ignored.
 */
export function useOpenPhoto(count: number): {
  /** The open photo, from 0, or `null`. Always `null` on the server. */
  index: number | null;
  open: (index: number) => void;
  show: (index: number) => void;
  close: () => void;
} {
  const hash = useSyncExternalStore(
    subscribe,
    () => window.location.hash,
    () => "",
  );

  const open = useCallback((index: number) => {
    window.history.pushState({ [ADDED_HERE]: true }, "", photoHash(index));
    notify();
  }, []);

  const show = useCallback((index: number) => {
    if (window.location.hash === photoHash(index)) return;
    const state = { [ADDED_HERE]: wasAddedHere() };
    window.history.replaceState(state, "", photoHash(index));
    notify();
  }, []);

  const close = useCallback(() => {
    if (wasAddedHere()) return window.history.back();
    const { pathname, search } = window.location;
    window.history.replaceState(null, "", `${pathname}${search}`);
    notify();
  }, []);

  return { index: photoIndexFromHash(hash, count), open, show, close };
}
