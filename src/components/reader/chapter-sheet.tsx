"use client";

import Link from "next/link";
import { List } from "lucide-react";
import { routes } from "@/lib/routes";
import { cn } from "@/lib/utils";
import { messages } from "@/messages/en";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";

type ChapterSheetProps = {
  slug: string;
  chapterNumbers: number[];
  current: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

/** Side sheet with every chapter of the title. */
export function ChapterSheet({
  slug,
  chapterNumbers,
  current,
  open,
  onOpenChange,
}: ChapterSheetProps) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetTrigger
        aria-label={messages.reader.chapterList}
        className="grid size-10 place-items-center rounded-md text-muted-foreground hover:bg-secondary hover:text-foreground"
      >
        <List className="size-5" aria-hidden="true" />
      </SheetTrigger>
      <SheetContent side="right">
        <SheetHeader>
          <SheetTitle>{messages.reader.chapterList}</SheetTitle>
        </SheetHeader>
        <ol className="flex flex-col gap-1 overflow-y-auto px-4 pb-6">
          {chapterNumbers.map((n) => (
            <li key={n}>
              <Link
                href={routes.chapter(slug, n)}
                aria-current={n === current ? "page" : undefined}
                className={cn(
                  "flex h-11 items-center rounded-md px-3 text-sm",
                  n === current
                    ? "bg-secondary text-primary"
                    : "text-foreground hover:bg-secondary",
                )}
              >
                {messages.title.chapter} {n}
              </Link>
            </li>
          ))}
        </ol>
      </SheetContent>
    </Sheet>
  );
}
