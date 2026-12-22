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
  /** Numbers of the visible chapters, ascending. */
  chapterNumbers: number[];
};

const getServerSnapshot = (): string | null => null;

/**
 * "Read from start", or "Continue chapter N" when this browser has progress
 * for a chapter that still exists.
 */
export function ResumeButton({ slug, chapterNumbers }: ResumeButtonProps) {
  const raw = useSyncExternalStore(
    subscribeProgress,
    readProgressRaw,
    getServerSnapshot,
  );
  const saved = useMemo(() => parseProgress(raw)[slug], [raw, slug]);

  const first = chapterNumbers[0];
  if (first === undefined) return null;

  const resume =
    saved && chapterNumbers.includes(saved.chapterNumber) ? saved : null;
  const className = cn(buttonVariants({ size: "lg" }), "h-11 px-6 text-base");

  return resume ? (
    <Link
      href={routes.chapter(slug, resume.chapterNumber, resume.page)}
      className={className}
    >
      {messages.titleDetail.continueChapter} {resume.chapterNumber}
    </Link>
  ) : (
    <Link href={routes.chapter(slug, first)} className={className}>
      {messages.titleDetail.readFromStart}
    </Link>
  );
}
