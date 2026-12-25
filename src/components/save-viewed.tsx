"use client";

import { useEffect } from "react";
import { writeProgress } from "@/lib/reading-progress";

/**
 * Remembers in this browser that a video or an album was opened, for the
 * "Recently viewed" row. A comic is remembered by the reader instead.
 */
export function SaveViewed({
  type,
  slug,
  titleName,
}: {
  type: "VIDEO" | "ALBUM";
  slug: string;
  titleName: string;
}) {
  useEffect(() => {
    writeProgress(slug, {
      titleName,
      type,
      chapterNumber: 1,
      page: 1,
      updatedAt: Date.now(),
    });
  }, [type, slug, titleName]);
  return null;
}
