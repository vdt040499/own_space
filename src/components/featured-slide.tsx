import { BookOpen, Play } from "lucide-react";
import Link from "next/link";
import { FreshBadge } from "@/components/fresh-badge";
import { TitleBackdrop } from "@/components/title-backdrop";
import { TitleCover } from "@/components/title-cover";
import { buttonVariants } from "@/components/ui/button";
import { cardMeta, type CardTitle } from "@/lib/card-title";
import { routes } from "@/lib/routes";
import { cn } from "@/lib/utils";
import { messages } from "@/messages/en";

type FeaturedSlideProps = {
  title: CardTitle & { description: string };
  /** The first slide holds the page's main heading and loads its cover first. */
  first: boolean;
};

/**
 * One title of the home banner. On a phone the cover fills the banner behind
 * the text; from 768 px it stands beside the text in its own shape.
 */
export function FeaturedSlide({ title, first }: FeaturedSlideProps) {
  const isVideo = title.type === "VIDEO";
  const TypeIcon = isVideo ? Play : BookOpen;
  const meta = [cardMeta(title, messages.title.chapter), title.genres[0]]
    .filter(Boolean)
    .join(" · ");
  const Heading = first ? "h1" : "h2";

  return (
    <div className="relative isolate h-[31rem] overflow-hidden md:h-[30rem]">
      <TitleBackdrop title={title} />

      <div className="mx-auto flex h-full max-w-6xl flex-col justify-end gap-12 px-4 pb-14 md:flex-row-reverse md:items-center md:justify-between md:px-8 md:pt-6">
        <div
          className={cn(
            "absolute inset-x-0 top-0 -z-10 [mask-image:linear-gradient(to_bottom,black_45%,transparent)]",
            "md:static md:z-0 md:shrink-0 md:overflow-hidden md:rounded-lg md:shadow-2xl md:ring-1 md:shadow-black/70 md:ring-white/10 md:[mask-image:none]",
            isVideo
              ? "aspect-video md:w-[26rem] lg:w-[34rem]"
              : "h-[26rem] md:aspect-[2/3] md:h-[23rem]",
          )}
        >
          <TitleCover
            title={title}
            ratio={isVideo ? "16:9" : "2:3"}
            decorative
            priority={first}
            className="object-top"
          />
        </div>

        {/* On a phone the text lies on the cover, so darken what is behind it. */}
        <div
          aria-hidden="true"
          className="absolute inset-x-0 bottom-0 -z-10 h-[27rem] bg-gradient-to-t from-background from-35% via-background/75 via-70% to-transparent md:hidden"
        />

        <div className="min-w-0 max-w-xl">
          <p className="flex items-center gap-2 text-sm font-medium text-foreground">
            <TypeIcon className="size-4 text-primary" aria-hidden="true" />
            {isVideo ? messages.card.video : messages.card.comic}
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
          <Link
            href={routes.title(title.slug)}
            className={cn(
              buttonVariants({ size: "lg" }),
              "mt-5 h-11 px-6 text-base",
            )}
          >
            <TypeIcon className="size-4" aria-hidden="true" />
            {isVideo ? messages.home.watchNow : messages.home.readNow}
          </Link>
        </div>
      </div>
    </div>
  );
}
