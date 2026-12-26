import { Plus } from "lucide-react";
import Link from "next/link";
import { OwnerOnlyBadge } from "@/components/admin/owner-only";
import { PageHeading } from "@/components/admin/page-heading";
import { Panel } from "@/components/admin/panel";
import { StatusBadge } from "@/components/admin/status-badge";
import { ChipLink } from "@/components/chip-link";
import { EmptyState } from "@/components/empty-state";
import { FrameArt } from "@/components/frame-art";
import { buttonVariants } from "@/components/ui/button";
import {
  filterLibrary,
  LIBRARY_FILTERS,
  libraryFilterInput,
} from "@/lib/admin-library";
import { cardArt } from "@/lib/album-art";
import { countLabel } from "@/lib/count-label";
import { formatDuration } from "@/lib/format-duration";
import { routes } from "@/lib/routes";
import { messages } from "@/messages/en";
import { listAttentionChapters } from "@/server/admin/chapters";
import { listAttentionAlbums } from "@/server/admin/photos";
import { listAdminTitles } from "@/server/admin/titles";
import { listAttentionVideos } from "@/server/admin/videos";
import { requireAdmin } from "@/server/auth/require";
import { db } from "@/server/db/client";
import { countLeftoverFiles } from "@/server/jobs/deletions";

type AdminTitle = Awaited<ReturnType<typeof listAdminTitles>>[number];

/** "Comic · 12 chapters", "Video · 1:05" or "Album · 24 photos". */
function describe(title: AdminTitle): string {
  const { chapters, photos } = title._count;
  const duration = title.video?.durationSec;
  const size = {
    COMIC: countLabel(chapters, messages.title.chapterCount),
    VIDEO: duration ? formatDuration(duration) : null,
    ALBUM: countLabel(photos, messages.title.photoCount),
  }[title.type];
  return [messages.card.type[title.type], size].filter(Boolean).join(" · ");
}

export default async function AdminHomePage({
  searchParams,
}: PageProps<"/admin">) {
  await requireAdmin();
  const show = libraryFilterInput.parse((await searchParams).show);
  const [titles, chapters, videos, albums, leftoverFiles] = await Promise.all([
    listAdminTitles(db),
    listAttentionChapters(db),
    listAttentionVideos(db),
    listAttentionAlbums(db),
    countLeftoverFiles(db),
  ]);
  const attention = [
    ...chapters.map((c) => ({
      id: c.id,
      status: c.status,
      href: routes.admin.chapter(c.id),
      text: `${c.title.name} · ${messages.title.chapter} ${Number(c.number)}`,
    })),
    ...videos.map((v) => ({
      id: v.id,
      status: v.status,
      href: routes.admin.title(v.titleId),
      text: v.title.name,
    })),
    ...albums.map(({ id, name, status, count }) => ({
      id,
      status,
      href: routes.admin.title(id),
      text: `${name} · ${countLabel(
        count,
        status === "FAILED"
          ? messages.admin.photos.failedCount
          : messages.admin.photos.processingCount,
      )}`,
    })),
  ];
  const unpublished = filterLibrary(titles, "unpublished").length;
  const stats = [
    {
      label: messages.admin.stats.comics,
      value: filterLibrary(titles, "comics").length,
    },
    {
      label: messages.admin.stats.videos,
      value: filterLibrary(titles, "videos").length,
    },
    {
      label: messages.admin.stats.albums,
      value: filterLibrary(titles, "albums").length,
    },
    {
      label: messages.admin.stats.published,
      value: titles.length - unpublished,
    },
    { label: messages.admin.stats.unpublished, value: unpublished },
  ];
  const shown = filterLibrary(titles, show);

  return (
    <div className="flex flex-col gap-6">
      <PageHeading
        title={messages.admin.titles}
        action={
          <Link
            href={routes.admin.newTitle}
            className={buttonVariants({ size: "lg" })}
          >
            <Plus aria-hidden="true" />
            {messages.admin.newTitle}
          </Link>
        }
      />

      <dl
        aria-label={messages.admin.stats.heading}
        // Five numbers: three over two on a phone, one line from 768 px.
        className="grid grid-cols-6 gap-px overflow-hidden rounded-lg border border-border bg-border md:grid-cols-5"
      >
        {stats.map(({ label, value }) => (
          <div
            key={label}
            className="col-span-2 flex flex-col-reverse bg-card px-4 py-3 nth-[n+4]:col-span-3 md:col-span-1 md:nth-[n+4]:col-span-1"
          >
            <dt className="text-sm text-muted-foreground">{label}</dt>
            <dd className="text-2xl font-semibold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>

      {attention.length > 0 ? (
        <Panel id="attention" heading={messages.admin.chapters.attention}>
          <ul className="-mx-4 -mb-4 divide-y divide-border border-t border-border md:-mx-5 md:-mb-5">
            {attention.map((item) => (
              <li key={item.id}>
                <Link
                  href={item.href}
                  className="flex items-center gap-4 px-4 py-3 -outline-offset-2 hover:bg-muted md:px-5"
                >
                  <span className="min-w-0 flex-1 truncate font-medium">
                    {item.text}
                  </span>
                  <StatusBadge status={item.status} />
                </Link>
              </li>
            ))}
          </ul>
        </Panel>
      ) : null}

      {leftoverFiles > 0 ? (
        <p className="text-sm text-muted-foreground">
          {countLabel(leftoverFiles, messages.admin.leftoverFiles)}
        </p>
      ) : null}

      <div className="flex flex-col gap-4">
        <nav aria-label={messages.admin.filter.label}>
          <ul className="flex flex-wrap gap-2">
            {LIBRARY_FILTERS.map((filter) => (
              <li key={filter}>
                <ChipLink
                  href={routes.admin.library(
                    filter === "all" ? undefined : filter,
                  )}
                  active={filter === show}
                >
                  {messages.admin.filter[filter]}
                </ChipLink>
              </li>
            ))}
          </ul>
        </nav>

        {shown.length === 0 ? (
          <EmptyState
            message={
              titles.length === 0
                ? messages.admin.emptyTitles
                : messages.admin.emptyFilter
            }
          />
        ) : (
          <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-card">
            {shown.map((title) => (
              <li key={title.id}>
                <Link
                  href={routes.admin.title(title.id)}
                  className="flex items-center gap-3 p-3 -outline-offset-2 hover:bg-muted sm:gap-4"
                >
                  <span className="relative block aspect-video w-18 shrink-0 overflow-hidden rounded-sm bg-muted sm:w-28">
                    <FrameArt title={{ ...title, ...cardArt(title) }} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="line-clamp-2 font-medium sm:line-clamp-1">
                      {title.name}
                    </span>
                    <span className="mt-0.5 block text-xs text-muted-foreground sm:text-sm">
                      {describe(title)}
                    </span>
                  </span>
                  {title.ownerOnly ? <OwnerOnlyBadge /> : null}
                  <StatusBadge
                    status={
                      title.video && title.status !== "PUBLISHED"
                        ? title.video.status
                        : title.status
                    }
                  />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
