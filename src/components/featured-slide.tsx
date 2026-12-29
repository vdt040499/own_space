import { FlightLink } from "@/components/cover-flight";
import { FreshBadge } from "@/components/fresh-badge";
import { TitleBackdrop } from "@/components/title-backdrop";
import { TitleCover } from "@/components/title-cover";
import { TYPE_ICONS } from "@/components/type-icons";
import { buttonVariants } from "@/components/ui/button";
import { cardMeta, type CardTitle } from "@/lib/card-title";
import { toFlightTitle } from "@/lib/flight-title";
import { cn } from "@/lib/utils";
import { messages } from "@/messages/en";

type FeaturedSlideProps = {
  title: CardTitle & { description: string };
  /** The first slide holds the page's main heading and loads its cover first. */
  first: boolean;
};

/**
 * The shade behind the text. It belongs to the text and grows with it, so a
 * long name stays readable on a white cover too. Wider than the slide, so its
 * sides never show while swiping.
 */
const SHADE_CLASS =
  "relative before:absolute before:-inset-x-full before:-top-24 before:-bottom-14 before:-z-10 before:bg-gradient-to-t before:from-background before:from-25% before:via-background/75 before:via-75% before:to-transparent md:before:-inset-x-32 md:before:-inset-y-24 md:before:bg-none md:before:bg-[radial-gradient(closest-side,var(--background),transparent)] md:before:opacity-50";

/**
 * One title of the home banner. On a phone the cover fills the banner behind
 * the text; from 768 px it stands beside the text in its own shape.
 */
export function FeaturedSlide({ title, first }: FeaturedSlideProps) {
  const isVideo = title.type === "VIDEO";
  const TypeIcon = TYPE_ICONS[title.type];
  const meta = [cardMeta(title, messages.title.chapter), title.genres[0]]
    .filter(Boolean)
    .join(" · ");
  const Heading = first ? "h1" : "h2";

  return (
    <div className="hero-slide relative isolate h-[36rem] overflow-hidden md:h-[36rem]">
      <TitleBackdrop title={title} />

      <div className="mx-auto flex h-full max-w-6xl flex-col justify-end gap-12 px-4 pb-14 md:flex-row-reverse md:items-center md:justify-between md:px-8 md:pt-16">
        <div
          className={cn(
            "hero-art absolute inset-x-0 top-0 -z-10 [mask-image:linear-gradient(to_bottom,black_55%,transparent)]",
            "md:static md:z-0 md:shrink-0 md:overflow-hidden md:rounded-lg md:shadow-2xl md:ring-1 md:shadow-black/70 md:ring-white/10 md:[mask-image:none]",
            isVideo
              ? "h-[25rem] md:aspect-video md:h-auto md:w-[26rem] lg:w-[36rem]"
              : "h-[33rem] md:aspect-[2/3] md:h-[27rem]",
          )}
        >
          <TitleCover
            title={title}
            ratio={isVideo ? "16:9" : "2:3"}
            decorative
            priority={first}
            className="hero-drift object-top"
          />
        </div>

        {/* Keeps the clear top bar readable. */}
        <div
          aria-hidden="true"
          className="absolute inset-x-0 top-0 -z-10 h-28 bg-gradient-to-b from-background/85 via-background/60 via-45% to-transparent"
        />

        <div className={cn("hero-copy min-w-0 max-w-xl", SHADE_CLASS)}>
          <p className="flex items-center gap-2 text-sm font-medium text-foreground">
            <TypeIcon className="size-4 text-primary" aria-hidden="true" />
            {messages.card.type[title.type]}
            <FreshBadge fresh={title.fresh} />
          </p>
          <Heading className="mt-2 line-clamp-3 pb-1.5 font-heading text-4xl leading-[1.05] font-bold text-balance break-words lg:text-6xl">
            {title.name}
          </Heading>
          {meta ? (
            <p className="mt-1.5 text-sm text-foreground/80">{meta}</p>
          ) : null}
          <p className="mt-3 line-clamp-2 max-w-prose text-base leading-relaxed text-foreground/85 md:line-clamp-3">
            {title.description}
          </p>
          {/* The picture does not fly: on a phone it fills the banner. */}
          <FlightLink
            title={toFlightTitle(title)}
            className={cn(
              buttonVariants({ size: "lg" }),
              "press mt-5 h-12 rounded-full px-7 text-base",
            )}
          >
            <TypeIcon className="size-4" aria-hidden="true" />
            {isVideo ? messages.home.watchNow : messages.home.readNow}
          </FlightLink>
        </div>
      </div>
    </div>
  );
}
