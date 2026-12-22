"use client";

import { useSyncExternalStore } from "react";
import {
  parseReaderWidth,
  readWidthRaw,
  subscribeWidth,
  writeWidth,
  type ReaderWidth,
} from "@/lib/reader-width";
import { cn } from "@/lib/utils";
import { messages } from "@/messages/vi";

const OPTIONS: { value: ReaderWidth; label: string }[] = [
  { value: "narrow", label: messages.reader.widthNarrow },
  { value: "medium", label: messages.reader.widthMedium },
  { value: "full", label: messages.reader.widthFull },
];

const getServerSnapshot = (): string | null => null;

/** The saved width. Server and first client render use the default. */
export function useReaderWidth(): ReaderWidth {
  const raw = useSyncExternalStore(
    subscribeWidth,
    readWidthRaw,
    getServerSnapshot,
  );
  return parseReaderWidth(raw);
}

/** Three-way width switch; each option is a button so it works by keyboard and tap. */
export function WidthSetting() {
  const current = useReaderWidth();
  return (
    <div role="group" aria-label={messages.reader.width} className="flex gap-1">
      {OPTIONS.map(({ value, label }) => (
        <button
          key={value}
          type="button"
          aria-pressed={current === value}
          aria-label={label}
          onClick={() => writeWidth(value)}
          className={cn(
            "h-9 rounded-md px-3 text-sm",
            current === value
              ? "bg-primary text-primary-foreground"
              : "bg-secondary text-muted-foreground hover:text-foreground",
          )}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
