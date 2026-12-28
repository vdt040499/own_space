import { FeaturedCarousel } from "@/components/featured-carousel";
import { FeaturedSlide } from "@/components/featured-slide";
import { PageIn } from "@/components/page-motion";
import { FrameTrack, HomeRow, PosterMosaic } from "@/components/home-row";
import { RecentRow } from "@/components/recent-row";
import { toCardTitle } from "@/lib/card-title";
import { hasContent, pickFeatured, withoutFeatured } from "@/lib/featured";
import { progressAccount } from "@/lib/reading-progress";
import { routes } from "@/lib/routes";
import { messages } from "@/messages/en";
import { requireUser } from "@/server/auth/require";
import { listNewest } from "@/server/catalog/queries";

/** How many titles each home row asks for. */
const HOME_ROW_SIZE = 15;

export default async function HomePage() {
  const user = await requireUser(routes.home);

  const [comics, videos, albums] = await Promise.all([
    listNewest("COMIC", HOME_ROW_SIZE),
    listNewest("VIDEO", HOME_ROW_SIZE),
    listNewest("ALBUM", HOME_ROW_SIZE),
  ]);
  const featured = pickFeatured(comics.filter(hasContent), videos);

  return (
    <PageIn>
      <div>
        {featured.length > 0 ? (
          <FeaturedCarousel
            slides={featured.map((title, index) => ({
              slug: title.slug,
              name: title.name,
              content: (
                <FeaturedSlide
                  title={{
                    ...toCardTitle(title),
                    description: title.description,
                  }}
                  first={index === 0}
                />
              ),
            }))}
          />
        ) : null}
        <div className="mx-auto max-w-6xl">
          <RecentRow account={progressAccount(user)} />
          <HomeRow
            id="new"
            heading={messages.home.newComics}
            seeAllHref={routes.browseWith({ type: "COMIC" })}
            isEmpty={comics.length === 0}
          >
            <PosterMosaic
              items={withoutFeatured(comics, featured).map(toCardTitle)}
            />
          </HomeRow>
          <HomeRow
            id="videos"
            heading={messages.home.newVideos}
            seeAllHref={routes.videos}
            isEmpty={videos.length === 0}
          >
            <FrameTrack
              items={withoutFeatured(videos, featured).map(toCardTitle)}
            />
          </HomeRow>
          {albums.length > 0 ? (
            <HomeRow
              id="albums"
              heading={messages.home.newAlbums}
              seeAllHref={routes.albums}
            >
              <FrameTrack items={albums.map(toCardTitle)} />
            </HomeRow>
          ) : null}
        </div>
      </div>
    </PageIn>
  );
}
