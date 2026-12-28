"use client";

import { Check } from "lucide-react";
import Link from "next/link";
import { useCallback, useMemo, useSyncExternalStore } from "react";
import { EmptyState } from "@/components/empty-state";
import {
  chapterPercent,
  parseProgress,
  readProgressRaw,
  subscribeProgress,
} from "@/lib/reading-progress";
import { routes } from "@/lib/routes";
import { cn } from "@/lib/utils";
import { messages } from "@/messages/en";

const getServerSnapshot = (): string | null => null;

/** The large number behind the text. CSS draws it, so the link's text is clean. */
const NUMBER_CLASS =
  "before:absolute before:-top-2 before:right-2.5 before:-z-10 before:font-heading before:text-7xl before:leading-none before:font-bold before:text-foreground/15 before:lining-nums before:content-[attr(data-number)] hover:before:text-primary/50";

/** "2.5" and "120" are wide, and would reach under the text on a phone. */
const WIDE_NUMBER_LENGTH = 3;

/** Chapter links for a comic, with the place where reading stopped marked. */
export function ChapterList({
  account,
  slug,
  chapters,
}: {
  /** From `progressAccount()`. */
  account: string | null;
  slug: string;
  chapters: { number: number; name: string | null }[];
}) {
  const raw = useSyncExternalStore(
    subscribeProgress,
    useCallback(() => readProgressRaw(account), [account]),
    getServerSnapshot,
  );
  const saved = useMemo(() => parseProgress(raw)[slug], [raw, slug]);

  if (chapters.length === 0) {
    return <EmptyState message={messages.titleDetail.noChapters} />;
  }
  return (
    <ol
      aria-label={messages.titleDetail.chapters}
      className="reveal-items grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4"
    >
      {chapters.map(({ number, name }) => {
        const label = `${messages.title.chapter} ${number}`;
        const current = saved?.chapterNumber === number;
        const passed = saved !== undefined && number < saved.chapterNumber;
        const percent = current ? chapterPercent(saved) : null;
        return (
          <li key={number}>
            <Link
              data-number={number}
              href={routes.chapter(
                slug,
                number,
                current ? saved.page : undefined,
              )}
              className={cn(
                "group press relative isolate flex h-24 flex-col justify-end overflow-hidden rounded-lg border border-border bg-card p-3.5 text-sm font-medium hover:border-primary/60",
                NUMBER_CLASS,
                String(number).length >= WIDE_NUMBER_LENGTH &&
                  "before:top-0 before:text-5xl",
                current &&
                  "border-primary/70 bg-primary/10 before:text-primary/45",
              )}
            >
              <span className="flex items-center gap-1.5">
                {passed ? (
                  <Check
                    role="img"
                    aria-label={messages.titleDetail.chapterPassed}
                    className="size-4 text-primary"
                  />
                ) : null}
                <span className={cn(passed && "text-muted-foreground")}>
                  {label}
                </span>
              </span>
              {current ? (
                <span className="mt-0.5 text-xs font-normal text-primary">
                  {messages.card.page} {saved.page}
                </span>
              ) : name && name !== label ? (
                /* Some chapters are just named "Chapter 3"; do not say it twice. */
                <span className="mt-0.5 truncate text-xs font-normal text-muted-foreground">
                  {name}
                </span>
              ) : null}
              {percent !== null ? (
                <progress
                  value={percent}
                  max={100}
                  aria-label={messages.card.progress}
                  className="absolute inset-x-0 bottom-0 h-1 w-full appearance-none bg-white/15 [&::-moz-progress-bar]:bg-primary [&::-webkit-progress-bar]:bg-transparent [&::-webkit-progress-value]:bg-primary"
                />
              ) : null}
            </Link>
          </li>
        );
      })}
    </ol>
  );
}
