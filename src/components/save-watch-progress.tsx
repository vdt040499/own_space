"use client";

import { useEffect } from "react";
import { writeProgress } from "@/lib/reading-progress";

/** Remembers in this browser which episode was opened last. */
export function SaveWatchProgress({
  slug,
  titleName,
  number,
}: {
  slug: string;
  titleName: string;
  number: number;
}) {
  useEffect(() => {
    writeProgress(slug, {
      titleName,
      type: "VIDEO",
      chapterNumber: number,
      page: 1,
      updatedAt: Date.now(),
    });
  }, [slug, titleName, number]);
  return null;
}
