"use client";

import { useEffect } from "react";
import { syncProgress } from "@/lib/progress-sync";

/** Fetches what other devices saved, each time the page is opened. */
export function useProgressSync(account: string | null): void {
  useEffect(() => {
    void syncProgress(account);
  }, [account]);
}
