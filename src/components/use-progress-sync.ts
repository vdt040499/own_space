"use client";

import { useEffect } from "react";
import { syncProgress } from "@/lib/progress-sync";

/**
 * Fetches what other devices saved, each time the page is opened and each time
 * someone comes back to its tab: a phone keeps a tab open for days, and its old
 * "Continue" link would lead back to a place left long ago.
 */
export function useProgressSync(account: string | null): void {
  useEffect(() => {
    const sync = () => void syncProgress(account);
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") sync();
    };
    sync();
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () =>
      document.removeEventListener("visibilitychange", onVisibilityChange);
  }, [account]);
}
