import { ContentRow } from "@/components/content-row";
import { ContinueRow } from "@/components/continue-row";
import { FeaturedHero } from "@/components/featured-hero";
import { toCardTitle } from "@/lib/card-title";
import { routes } from "@/lib/routes";
import { messages } from "@/messages/vi";
import { requireUser } from "@/server/auth/require";
import { getTitleBySlug, listTitles } from "@/server/catalog/queries";

/** How many titles each home row shows. */
const HOME_ROW_SIZE = 12;

export default async function HomePage() {
  await requireUser(routes.home);

  const [comics, videos] = await Promise.all([
    listTitles({ type: "COMIC", limit: HOME_ROW_SIZE }),
    listTitles({ type: "VIDEO", limit: HOME_ROW_SIZE }),
  ]);
  const newest = comics.items[0];
  const featured = newest ? await getTitleBySlug(newest.slug) : null;

  return (
    <>
      {featured ? (
        <FeaturedHero
          title={{
            ...toCardTitle(featured),
            description: featured.description,
          }}
        />
      ) : null}
      <div className="mx-auto max-w-6xl">
        <ContinueRow />
        <ContentRow
          row={{
            id: "new",
            heading: messages.home.newUpdates,
            items: comics.items.map(toCardTitle),
            hideWhenEmpty: false,
          }}
          seeAllHref={routes.browseWith({ type: "COMIC" })}
        />
        <ContentRow
          row={{
            id: "videos",
            heading: messages.home.newVideos,
            items: videos.items.map(toCardTitle),
            hideWhenEmpty: false,
            variant: "video",
          }}
          seeAllHref={routes.videos}
        />
      </div>
    </>
  );
}
