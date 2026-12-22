"use client";

import Link from "next/link";
import { useMemo, useSyncExternalStore } from "react";
import { buttonVariants } from "@/components/ui/button";
import {
  parseProgress,
  readProgressRaw,
  subscribeProgress,
} from "@/lib/reading-progress";
import { routes } from "@/lib/routes";
import { cn } from "@/lib/utils";
import { messages } from "@/messages/vi";

type ResumeButtonProps = {
  slug: string;
  type: "COMIC" | "VIDEO";
  /** Numbers of the visible chapters or episodes, ascending. */
  numbers: number[];
};

const getServerSnapshot = (): string | null => null;

/**
 * "Start from the beginning", or "Continue at N" when this browser has progress
 * for a chapter or episode that still exists.
 */
export function ResumeButton({ slug, type, numbers }: ResumeButtonProps) {
  const raw = useSyncExternalStore(
    subscribeProgress,
    readProgressRaw,
    getServerSnapshot,
  );
  const saved = useMemo(() => parseProgress(raw)[slug], [raw, slug]);

  const first = numbers[0];
  if (first === undefined) return null;

  const resume = saved && numbers.includes(saved.chapterNumber) ? saved : null;
  const number = resume?.chapterNumber ?? first;
  const isVideo = type === "VIDEO";
  const { titleDetail } = messages;

  return (
    <Link
      href={
        isVideo
          ? routes.episode(slug, number)
          : routes.chapter(slug, number, resume?.page)
      }
      className={cn(buttonVariants({ size: "lg" }), "h-11 px-6 text-base")}
    >
      {resume
        ? `${isVideo ? titleDetail.continueEpisode : titleDetail.continueChapter} ${number}`
        : isVideo
          ? titleDetail.watchFromStart
          : titleDetail.readFromStart}
    </Link>
  );
}
