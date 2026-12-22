import { ContentRow } from "@/components/content-row";
import { FeaturedHero } from "@/components/featured-hero";
import {
  continueReading,
  featuredTitle,
  type HomeRow,
  newComics,
  newVideos,
  visibleRows,
} from "@/lib/placeholder/titles";
import { routes } from "@/lib/routes";
import { messages } from "@/messages/vi";
import { requireUser } from "@/server/auth/require";

const SEE_ALL_HREF: Record<string, string> = {
  continue: routes.browse,
  new: routes.browse,
  videos: routes.videos,
};

export default async function HomePage() {
  await requireUser(routes.home);
  const rows: HomeRow[] = [
    {
      id: "continue",
      heading: messages.home.continueReading,
      items: continueReading,
      hideWhenEmpty: true,
    },
    {
      id: "new",
      heading: messages.home.newUpdates,
      items: newComics,
      hideWhenEmpty: false,
    },
    {
      id: "videos",
      heading: messages.home.newVideos,
      items: newVideos,
      hideWhenEmpty: false,
      variant: "video",
    },
  ];

  return (
    <>
      <FeaturedHero title={featuredTitle} />
      <div className="mx-auto max-w-6xl">
        {visibleRows(rows).map((row) => (
          <ContentRow
            key={row.id}
            row={row}
            seeAllHref={SEE_ALL_HREF[row.id] ?? routes.browse}
          />
        ))}
      </div>
    </>
  );
}
