"use client";

import { useMemo, useSyncExternalStore } from "react";
import { ContentRow } from "@/components/content-row";
import type { CardTitle } from "@/lib/card-title";
import {
  parseProgress,
  readProgressRaw,
  recentProgress,
  subscribeProgress,
} from "@/lib/reading-progress";
import { routes } from "@/lib/routes";
import { messages } from "@/messages/vi";

const getServerSnapshot = (): string | null => null;

/** "Continue" row from this browser's saved progress; hidden when empty. */
export function ContinueRow() {
  const raw = useSyncExternalStore(
    subscribeProgress,
    readProgressRaw,
    getServerSnapshot,
  );
  const { items, hrefs } = useMemo(() => {
    const recent = recentProgress(parseProgress(raw));
    const hrefs = new Map<string, string>();
    const items: CardTitle[] = recent.map(({ slug, entry }) => {
      hrefs.set(
        slug,
        entry.type === "VIDEO"
          ? routes.episode(slug, entry.chapterNumber)
          : routes.chapter(slug, entry.chapterNumber, entry.page),
      );
      return {
        slug,
        name: entry.titleName,
        type: entry.type,
        coverKey: null,
        genres: [],
        latestNumber: entry.chapterNumber,
      };
    });
    return { items, hrefs };
  }, [raw]);

  if (items.length === 0) return null;
  return (
    <ContentRow
      row={{
        id: "continue",
        heading: messages.home.continueReading,
        items,
        hideWhenEmpty: true,
      }}
      seeAllHref={routes.browse}
      getHref={(item) => hrefs.get(item.slug) ?? routes.title(item.slug)}
    />
  );
}
