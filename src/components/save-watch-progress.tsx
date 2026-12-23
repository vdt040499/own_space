"use client";

import { useEffect } from "react";
import { writeProgress } from "@/lib/reading-progress";

/** Remembers in this browser that this video was opened. */
export function SaveWatchProgress({
  slug,
  titleName,
}: {
  slug: string;
  titleName: string;
}) {
  useEffect(() => {
    writeProgress(slug, {
      titleName,
      type: "VIDEO",
      chapterNumber: 1,
      page: 1,
      updatedAt: Date.now(),
    });
  }, [slug, titleName]);
  return null;
}
