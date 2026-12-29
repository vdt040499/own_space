"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import { FrameCard } from "@/components/frame-card";
import {
  HomeRow,
  ROW_ITEM_WIDTH,
  ROW_TRACK_CLASS,
} from "@/components/home-row";
import { FrameCardSkeleton } from "@/components/card-skeletons";
import { ScrollTrack } from "@/components/scroll-track";
import { useProgressSync } from "@/components/use-progress-sync";
import type { CardTitle } from "@/lib/card-title";
import { RECENT_MAX } from "@/lib/catalog-schemas";
import {
  chapterPercent,
  parseProgress,
  readProgressRaw,
  recentProgress,
  subscribeProgress,
  type ProgressEntry,
} from "@/lib/reading-progress";
import { routes } from "@/lib/routes";
import { cn } from "@/lib/utils";
import { messages } from "@/messages/en";

const getServerSnapshot = (): string | null => null;

/** One place in the row; `card` is null while the server is being asked. */
type RecentItem = {
  slug: string;
  entry: ProgressEntry;
  card: CardTitle | null;
};

/** Current cards by slug; "failed" when the server could not be asked. */
type Cards = Map<string, CardTitle> | "failed";

/** What this browser remembers by itself, for when the server is out of reach. */
function savedCard(slug: string, entry: ProgressEntry): CardTitle {
  return {
    slug,
    name: entry.titleName,
    type: entry.type,
    coverKey: null,
    previewKeys: [],
    light: null,
    genres: [],
    latestNumber: null,
    durationSec: null,
    photoCount: null,
    fresh: null,
  };
}

async function fetchCards(slugs: string[], signal: AbortSignal) {
  const response = await fetch(routes.recentTitles(slugs), { signal });
  // An ended session redirects to the login page, which is not an answer.
  if (!response.ok || response.redirected) throw new Error("No cards.");
  const { items } = (await response.json()) as { items: CardTitle[] };
  return new Map(items.map((item) => [item.slug, item]));
}

/**
 * The titles opened last, newest first. The history is in localStorage, which
 * a personal account fills up with what other devices saved; names and covers come from the server, so they are current
 * and a title that was unpublished drops out. Hidden when there is nothing.
 */
export function RecentRow({
  account,
}: {
  /** From `progressAccount()`. */
  account: string | null;
}) {
  useProgressSync(account);
  const raw = useSyncExternalStore(
    subscribeProgress,
    useCallback(() => readProgressRaw(account), [account]),
    getServerSnapshot,
  );
  const recent = useMemo(
    () => recentProgress(parseProgress(raw)).slice(0, RECENT_MAX),
    [raw],
  );
  const slugKey = recent.map(({ slug }) => slug).join(",");
  const [cards, setCards] = useState<Cards | null>(null);

  useEffect(() => {
    if (!slugKey) return;
    const controller = new AbortController();
    fetchCards(slugKey.split(","), controller.signal)
      .then(setCards)
      .catch(() => {
        if (!controller.signal.aborted) setCards("failed");
      });
    return () => controller.abort();
  }, [slugKey]);

  const items = recent.flatMap(({ slug, entry }): RecentItem[] => {
    if (cards === null) return [{ slug, entry, card: null }];
    const card = cards === "failed" ? savedCard(slug, entry) : cards.get(slug);
    return card ? [{ slug, entry, card }] : [];
  });
  if (items.length === 0) return null;

  return (
    <HomeRow id="recent" heading={messages.home.recentlyViewed}>
      <ScrollTrack className={ROW_TRACK_CLASS}>
        {items.map(({ slug, entry, card }) => (
          <li
            key={slug}
            className={cn("shrink-0 snap-start", ROW_ITEM_WIDTH.frame)}
          >
            {card === null ? (
              <FrameCardSkeleton />
            ) : card.type !== "COMIC" ? (
              <FrameCard title={card} showType />
            ) : (
              <FrameCard
                title={card}
                showType
                href={routes.chapter(slug, entry.chapterNumber, entry.page)}
                meta={`${messages.title.chapter} ${entry.chapterNumber} · ${messages.card.page} ${entry.page}`}
                percent={chapterPercent(entry)}
              />
            )}
          </li>
        ))}
      </ScrollTrack>
    </HomeRow>
  );
}
