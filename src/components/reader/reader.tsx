"use client";

import { ArrowLeft, ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { ChapterSheet } from "@/components/reader/chapter-sheet";
import { ReaderPageImage } from "@/components/reader/reader-page-image";
import {
  useReaderWidth,
  WidthSetting,
} from "@/components/reader/width-setting";
import { Button, buttonVariants } from "@/components/ui/button";
import type { ChapterWithPages } from "@/lib/catalog-schemas";
import { titleImageUrl } from "@/lib/image-url";
import {
  READER_BARS_HIDE_AFTER_VIEWPORTS,
  READER_EAGER_PAGES,
  READER_PRELOAD_AHEAD,
  READER_PRELOAD_MARGIN,
  READER_PROGRESS_SAVE_MS,
  READER_PROGRESS_SYNC_MS,
} from "@/lib/reader-config";
import { createSyncTimer, syncProgress } from "@/lib/progress-sync";
import { READER_WIDTHS } from "@/lib/reader-width";
import { writeProgress } from "@/lib/reading-progress";
import { routes } from "@/lib/routes";
import { cn } from "@/lib/utils";
import { messages } from "@/messages/en";

type ReaderProps = {
  /** Whose progress to save, from `progressAccount()`. */
  account: string | null;
  chapter: ChapterWithPages;
  /** Every visible chapter number of the title, ascending. */
  chapterNumbers: number[];
  /**
   * "preview" is the admin's look before publishing: no progress is saved and
   * there is no chapter navigation.
   */
  mode?: "read" | "preview";
  /** Where the back arrow goes; the title page by default. */
  backHref?: string;
  /** Only in a preview: the pages are not in the public bucket. */
  ownerOnly?: boolean;
};

const TYPING_TAGS = new Set(["INPUT", "TEXTAREA", "SELECT"]);

/** True when a key press belongs to a form control, not to the reader. */
function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return TYPING_TAGS.has(target.tagName) || target.isContentEditable;
}

const NAV_BUTTON_CLASS = "h-11 min-w-11 gap-1 px-3";

/**
 * Previous or next chapter: a link when there is one, a disabled button when
 * there is not. The label is visible text only from `sm` up, but it is always
 * the accessible name.
 */
function ChapterNavButton({
  href,
  label,
  icon,
}: {
  href: string | null;
  label: string;
  icon: React.ReactNode;
}) {
  const content = (
    <>
      {icon}
      <span className="sr-only sm:not-sr-only">{label}</span>
    </>
  );
  return href ? (
    <Link
      href={href}
      className={cn(buttonVariants({ variant: "secondary" }), NAV_BUTTON_CLASS)}
    >
      {content}
    </Link>
  ) : (
    <Button variant="secondary" disabled className={NAV_BUTTON_CLASS}>
      {content}
    </Button>
  );
}

/**
 * Keeps the page reached in the address. A reload or the browser's Back opens
 * the chapter at that page, not at the one in the link that led here.
 */
function rememberInAddress(page: number): void {
  const { pathname, search, hash } = window.location;
  const next = page > 1 ? `#page-${page}` : "";
  if (next === hash) return;
  window.history.replaceState(null, "", `${pathname}${search}${next}`);
}

/** Full-screen vertical reader for one chapter. */
export function Reader({
  account,
  chapter,
  chapterNumbers,
  mode = "read",
  backHref,
  ownerOnly = false,
}: ReaderProps) {
  const preview = mode === "preview";
  const router = useRouter();
  const width = useReaderWidth();
  const columnRef = useRef<HTMLDivElement>(null);
  const [barsVisible, setBarsVisible] = useState(true);
  const [sheetOpen, setSheetOpen] = useState(false);
  // Index of the last page that may load now; later pages stay lazy.
  const [eagerUntil, setEagerUntil] = useState(READER_EAGER_PAGES - 1);

  const { titleSlug, titleName, number, prevNumber, nextNumber, pages } =
    chapter;
  const prevHref =
    prevNumber === null ? null : routes.chapter(titleSlug, prevNumber);
  const nextHref =
    nextNumber === null ? null : routes.chapter(titleSlug, nextNumber);

  // Preload: when a page comes near the screen, the next few start loading.
  useEffect(() => {
    const column = columnRef.current;
    if (!column) return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const index = Number((entry.target as HTMLElement).dataset.index);
          setEagerUntil((current) =>
            Math.max(current, index + READER_PRELOAD_AHEAD),
          );
        }
      },
      { rootMargin: READER_PRELOAD_MARGIN },
    );
    column
      .querySelectorAll<HTMLElement>("[data-testid='reader-page']")
      .forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [pages.length]);

  // Scroll: open at the saved page, hide or show the bars, remember where we are.
  useEffect(() => {
    const column = columnRef.current;
    if (!column) return;

    const hashPage = /^#page-(\d+)$/.exec(window.location.hash);
    if (hashPage)
      document.getElementById(`page-${hashPage[1]}`)?.scrollIntoView();

    let lastY = window.scrollY;
    let frame = 0;
    let saveTimer: ReturnType<typeof setTimeout> | undefined;
    const sync = createSyncTimer(
      () => void syncProgress(account),
      READER_PROGRESS_SYNC_MS,
    );

    const currentPage = (): number => {
      const els = column.querySelectorAll<HTMLElement>(
        "[data-testid='reader-page']",
      );
      for (const el of els) {
        if (el.getBoundingClientRect().bottom > 1) {
          return Number(el.id.replace("page-", ""));
        }
      }
      return pages.length;
    };

    const save = () => {
      saveTimer = undefined;
      // Already left for another page: nothing here can be measured, and the
      // address is not this chapter's any more.
      if (column.getClientRects().length === 0) return;
      const page = currentPage();
      writeProgress(account, titleSlug, {
        titleName,
        type: "COMIC",
        chapterNumber: number,
        page,
        pageCount: pages.length,
        updatedAt: Date.now(),
      });
      rememberInAddress(page);
      sync.saved();
    };
    const scheduleSave = () => {
      if (preview) return;
      saveTimer ??= setTimeout(save, READER_PROGRESS_SAVE_MS);
    };

    const onScroll = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const y = window.scrollY;
        const afterFirstScreen =
          y > window.innerHeight * READER_BARS_HIDE_AFTER_VIEWPORTS;
        if (y < lastY) setBarsVisible(true);
        else if (y > lastY && afterFirstScreen) setBarsVisible(false);
        lastY = y;
        scheduleSave();
      });
    };

    // Another app or tab is opened: this may be the last chance to save.
    const onVisibilityChange = () => {
      if (document.visibilityState !== "hidden") return;
      if (saveTimer) {
        clearTimeout(saveTimer);
        save();
      }
      sync.flush();
    };

    scheduleSave();
    window.addEventListener("scroll", onScroll, { passive: true });
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      window.removeEventListener("scroll", onScroll);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      cancelAnimationFrame(frame);
      // Do not save here: the page is hidden by now, so every element measures
      // 0 and the position would be wrong. Send what was saved before.
      if (saveTimer) clearTimeout(saveTimer);
      sync.flush();
    };
  }, [account, titleSlug, titleName, number, pages.length, preview]);

  // Keyboard: arrows change chapter; Tab brings the bars back for keyboard users.
  const onKeyDown = useCallback(
    (event: KeyboardEvent) => {
      if (event.key === "Tab") {
        setBarsVisible(true);
        return;
      }
      if (sheetOpen || isTypingTarget(event.target)) return;
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) {
        return;
      }
      if (event.key === "ArrowLeft" && prevHref) router.push(prevHref);
      if (event.key === "ArrowRight" && nextHref) router.push(nextHref);
    },
    [sheetOpen, prevHref, nextHref, router],
  );
  useEffect(() => {
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onKeyDown]);

  const barBase =
    "fixed inset-x-0 z-40 bg-background/95 transition-transform duration-200 motion-reduce:transition-none";

  return (
    <>
      <header
        inert={!barsVisible}
        className={cn(
          barBase,
          "top-0 border-b border-border",
          !barsVisible && "-translate-y-full",
        )}
      >
        <div className="mx-auto flex h-14 max-w-3xl items-center gap-2 px-2">
          <Link
            href={backHref ?? routes.title(titleSlug)}
            aria-label={
              preview
                ? messages.admin.chapters.backToChapter
                : messages.reader.back
            }
            className="grid size-10 place-items-center rounded-md text-muted-foreground hover:bg-secondary hover:text-foreground"
          >
            <ArrowLeft className="size-5" aria-hidden="true" />
          </Link>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{titleName}</p>
            <h1 className="truncate text-xs text-muted-foreground">
              {messages.title.chapter} {number}
            </h1>
          </div>
          {preview ? null : (
            <ChapterSheet
              slug={titleSlug}
              chapterNumbers={chapterNumbers}
              current={number}
              open={sheetOpen}
              onOpenChange={setSheetOpen}
            />
          )}
        </div>
        <span
          aria-hidden="true"
          className="read-line absolute inset-x-0 -bottom-px h-0.5 bg-primary"
        />
      </header>

      {/* Tapping the pages toggles the bars; keyboard users get them through Tab. */}
      <div onClick={() => setBarsVisible((visible) => !visible)}>
        <div
          ref={columnRef}
          data-testid="reader-column"
          className={cn("mx-auto w-full", READER_WIDTHS[width])}
        >
          {pages.map((p, index) => (
            <ReaderPageImage
              key={p.position}
              index={index}
              position={p.position}
              url={titleImageUrl({ ownerOnly }, p.imageKey)}
              width={p.width}
              height={p.height}
              eager={index <= eagerUntil}
              priority={index === 0}
            />
          ))}
        </div>

        <div className="mx-auto flex max-w-3xl flex-col items-center gap-4 px-4 pt-10 pb-32 text-center">
          <p className="font-heading text-xl">{messages.reader.endOfChapter}</p>
          {preview ? null : nextHref ? (
            <Link
              href={nextHref}
              className="group press flex w-full max-w-sm items-center justify-between gap-4 rounded-xl border border-border bg-card p-5 text-left hover:border-primary/60"
            >
              <span>
                <span className="block text-sm text-muted-foreground">
                  {messages.reader.nextChapter}
                </span>
                <span className="mt-1 block font-heading text-2xl font-semibold">
                  {messages.title.chapter} {nextNumber}
                </span>
              </span>
              <ChevronRight
                className="size-6 text-primary transition-transform group-hover:translate-x-1 motion-reduce:transition-none"
                aria-hidden="true"
              />
            </Link>
          ) : (
            <p className="text-sm text-muted-foreground">
              {messages.reader.lastChapter}
            </p>
          )}
        </div>
      </div>

      {preview ? null : (
        <nav
          inert={!barsVisible}
          aria-label={messages.reader.controls}
          className={cn(
            barBase,
            "bottom-0 border-t border-border pb-[env(safe-area-inset-bottom)]",
            !barsVisible && "translate-y-full",
          )}
        >
          <div className="mx-auto flex h-16 max-w-3xl items-center justify-between gap-2 px-2">
            <ChapterNavButton
              href={prevHref}
              label={messages.reader.prevChapter}
              icon={<ChevronLeft className="size-5" aria-hidden="true" />}
            />
            <WidthSetting />
            <ChapterNavButton
              href={nextHref}
              label={messages.reader.nextChapter}
              icon={<ChevronRight className="size-5" aria-hidden="true" />}
            />
          </div>
        </nav>
      )}
    </>
  );
}
