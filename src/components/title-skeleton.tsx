"use client";

import { useParams } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { FlightEnd, useFlight } from "@/components/cover-flight";
import { TitleBackdrop } from "@/components/title-backdrop";
import { TitleCover } from "@/components/title-cover";
import {
  ALBUM_HEADER_CLASS,
  ALBUM_NAME_CLASS,
  COMIC_COVER_CLASS,
  COMIC_GRID_CLASS,
  COMIC_NAME_CLASS,
  COMIC_TEXT_CLASS,
  VIDEO_GRID_CLASS,
  VIDEO_LIGHT_CLASS,
  VIDEO_NAME_CLASS,
  VIDEO_PLAYER_CLASS,
} from "@/components/title-layout";
import { Skeleton } from "@/components/ui/skeleton";
import { countLabel } from "@/lib/count-label";
import type { FlightTitle } from "@/lib/flight-title";
import { messages } from "@/messages/en";

/**
 * React waits for an eager picture without `onLoad` before it shows anything
 * around it, and meanwhile the skeleton of the home page would stand here.
 */
const DO_NOT_WAIT = () => {};

const PHOTOS = 6;

function Cover({
  title,
  ratio,
}: {
  title: FlightTitle;
  ratio: "2:3" | "16:9";
}) {
  return (
    <TitleCover
      title={title}
      ratio={ratio}
      decorative
      priority
      onLoad={DO_NOT_WAIT}
    />
  );
}

function Status({ children }: { children: ReactNode }) {
  return (
    // As tall as the screen: the top bar is clear only on a page that scrolls.
    <div role="status" aria-label={messages.a11y.loading} className="min-h-svh">
      {children}
    </div>
  );
}

/** A comic, whose cover and name may be known already. */
function ComicSkeleton({ title }: { title?: FlightTitle }) {
  return (
    <div className="relative isolate">
      {title ? <TitleBackdrop title={title} /> : null}
      <div className={COMIC_GRID_CLASS}>
        {title ? (
          <FlightEnd slug={title.slug} className={COMIC_COVER_CLASS}>
            <div className="aspect-[2/3]">
              <Cover title={title} ratio="2:3" />
            </div>
          </FlightEnd>
        ) : (
          <Skeleton className="aspect-[2/3] w-44 rounded-xl sm:row-span-2 sm:w-52 md:w-72" />
        )}
        <div className="self-end">
          <Skeleton className="h-14 w-16" />
          <Skeleton className="mt-3 h-5 w-28" />
        </div>
        <div className={COMIC_TEXT_CLASS}>
          {title ? (
            <p className={COMIC_NAME_CLASS}>{title.name}</p>
          ) : (
            <Skeleton className="h-20 w-4/5" />
          )}
          <Skeleton className="mt-4 h-13 w-full max-w-prose" />
          <Skeleton className="mt-2 h-5 w-56" />
          <Skeleton className="mt-6 h-12 w-full rounded-full sm:w-56" />
        </div>
      </div>
    </div>
  );
}

function VideoSkeleton({ title }: { title: FlightTitle }) {
  return (
    <div className="relative isolate">
      <div className={VIDEO_LIGHT_CLASS}>
        <TitleBackdrop title={title} />
      </div>
      <div className={VIDEO_GRID_CLASS}>
        <div className="flex min-w-0 flex-col gap-4">
          <FlightEnd slug={title.slug} className={VIDEO_PLAYER_CLASS}>
            <Cover title={title} ratio="16:9" />
          </FlightEnd>
          <p className={VIDEO_NAME_CLASS}>{title.name}</p>
          <Skeleton className="h-5 w-48" />
          <Skeleton className="h-14 w-full max-w-prose" />
        </div>
      </div>
    </div>
  );
}

function AlbumSkeleton({ title }: { title: FlightTitle }) {
  return (
    <>
      <div className="relative isolate">
        <TitleBackdrop title={title} />
        <div className={ALBUM_HEADER_CLASS}>
          <p className={ALBUM_NAME_CLASS}>{title.name}</p>
          <p className="mt-4 text-sm text-foreground/80">
            {countLabel(title.photoCount ?? 0, messages.title.photoCount)}
          </p>
          <Skeleton className="mt-4 h-14 w-full max-w-prose" />
        </div>
      </div>
      <div className="mx-auto grid max-w-6xl grid-cols-2 gap-1 px-1 md:grid-cols-3 md:px-8">
        {Array.from({ length: PHOTOS }, (_, i) => (
          <Skeleton key={i} className="aspect-[4/3] rounded-none" />
        ))}
      </div>
    </>
  );
}

const SKELETONS = {
  COMIC: ComicSkeleton,
  VIDEO: VideoSkeleton,
  ALBUM: AlbumSkeleton,
} as const;

function KnownTitle() {
  // Only the title in the address: the last tap can be long ago.
  const { slug } = useParams<{ slug: string }>();
  const flight = useFlight(slug);
  if (!flight) return <ComicSkeleton />;
  const Known = SKELETONS[flight.title.type];
  return <Known title={flight.title} />;
}

/** The page of a title while it loads, with what the tapped card knew. */
export function TitleSkeleton() {
  return (
    <Status>
      {/* The address is not known yet when Next prepares the skeleton. */}
      <Suspense fallback={<ComicSkeleton />}>
        <KnownTitle />
      </Suspense>
    </Status>
  );
}
