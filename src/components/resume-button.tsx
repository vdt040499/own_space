"use client";

import Link from "next/link";
import { useCallback, useMemo, useSyncExternalStore } from "react";
import { buttonVariants } from "@/components/ui/button";
import { useProgressSync } from "@/components/use-progress-sync";
import {
  parseProgress,
  readProgressRaw,
  subscribeProgress,
} from "@/lib/reading-progress";
import { routes } from "@/lib/routes";
import { cn } from "@/lib/utils";
import { messages } from "@/messages/en";

type ResumeButtonProps = {
  /** From `progressAccount()`. */
  account: string | null;
  slug: string;
  /** Numbers of the visible chapters, ascending. */
  chapterNumbers: number[];
};

const getServerSnapshot = (): string | null => null;

/**
 * "Read from start", or "Continue chapter N" when there is progress, from
 * here or another device, for a chapter that still exists.
 */
export function ResumeButton({
  account,
  slug,
  chapterNumbers,
}: ResumeButtonProps) {
  useProgressSync(account);
  const raw = useSyncExternalStore(
    subscribeProgress,
    useCallback(() => readProgressRaw(account), [account]),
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
