import Link from "next/link";
import { OwnerOnlyBadge } from "@/components/admin/owner-only";
import { StatusBadge } from "@/components/admin/status-badge";
import { buttonVariants } from "@/components/ui/button";
import { routes } from "@/lib/routes";
import { messages } from "@/messages/vi";
import { listAttentionChapters } from "@/server/admin/chapters";
import { listAdminTitles } from "@/server/admin/titles";
import { listAttentionVideos } from "@/server/admin/videos";
import { requireAdmin } from "@/server/auth/require";
import { db } from "@/server/db/client";

export default async function AdminHomePage() {
  await requireAdmin();
  const [titles, chapters, videos] = await Promise.all([
    listAdminTitles(db),
    listAttentionChapters(db),
    listAttentionVideos(db),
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
  ];

  return (
    <div className="flex flex-col gap-6">
      {attention.length > 0 ? (
        <section
          aria-labelledby="attention-heading"
          className="flex flex-col gap-3"
        >
          <h2 id="attention-heading" className="font-heading text-xl font-bold">
            {messages.admin.chapters.attention}
          </h2>
          <ul className="flex flex-col divide-y divide-border rounded-md border border-border">
            {attention.map((item) => (
              <li key={item.id}>
                <Link
                  href={item.href}
                  className="flex items-center gap-4 px-4 py-3 hover:bg-muted"
                >
                  <span className="min-w-0 flex-1 truncate font-medium">
                    {item.text}
                  </span>
                  <StatusBadge status={item.status} />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-heading text-3xl font-bold">
          {messages.admin.titles}
        </h1>
        <Link
          href={routes.admin.newTitle}
          className={buttonVariants({ size: "lg" })}
        >
          {messages.admin.newTitle}
        </Link>
      </div>

      {titles.length === 0 ? (
        <p className="text-muted-foreground">{messages.admin.emptyTitles}</p>
      ) : (
        <ul className="flex flex-col divide-y divide-border rounded-md border border-border">
          {titles.map((title) => (
            <li key={title.id}>
              <Link
                href={routes.admin.title(title.id)}
                className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 hover:bg-muted"
              >
                <span className="min-w-0 flex-1 truncate font-medium">
                  {title.name}
                </span>
                <span className="text-sm text-muted-foreground">
                  {title.type === "COMIC"
                    ? `${title._count.chapters} ${messages.admin.chapterCount}`
                    : messages.admin.fields.typeVideo}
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
  );
}
