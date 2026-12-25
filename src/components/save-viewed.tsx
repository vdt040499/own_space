"use client";

import { useEffect } from "react";
import { syncProgress } from "@/lib/progress-sync";
import { writeProgress } from "@/lib/reading-progress";

/**
 * Remembers that a video or an album was opened, for the "Recently viewed"
 * row. A comic is remembered by the reader instead.
 */
export function SaveViewed({
  account,
  type,
  slug,
  titleName,
}: {
  /** From `progressAccount()`. */
  account: string | null;
  type: "VIDEO" | "ALBUM";
  slug: string;
  titleName: string;
}) {
  useEffect(() => {
    writeProgress(account, slug, {
      titleName,
      type,
      chapterNumber: 1,
      page: 1,
      updatedAt: Date.now(),
    });
    void syncProgress(account);
  }, [account, type, slug, titleName]);
  return null;
}
