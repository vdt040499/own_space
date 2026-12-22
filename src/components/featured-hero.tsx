import Link from "next/link";
import { PlaceholderCover } from "@/components/placeholder-cover";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import type { CardTitle } from "@/lib/placeholder/titles";
import { routes } from "@/lib/routes";
import { cn } from "@/lib/utils";
import { messages } from "@/messages/vi";

type FeaturedHeroProps = {
  title: CardTitle & { description: string };
};

/**
 * The one loud element of design A: the cover glows behind the page like a
 * lit screen, with the title set large in the display face.
 */
export function FeaturedHero({ title }: FeaturedHeroProps) {
  const isVideo = title.type === "VIDEO";
  const unit = isVideo ? messages.title.episode : messages.title.chapter;
  const genre = title.genres[0];

  return (
    <section className="relative isolate overflow-hidden">
      {/* Blurred cover as the "screen glow"; decorative. */}
      <div aria-hidden="true" className="absolute inset-0 -z-10">
        <PlaceholderCover
          seed={title.slug}
          label=""
          ratio="2:3"
          className="scale-125 opacity-70 blur-3xl"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-background via-background/70 to-background/20" />
      </div>

      <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 pt-10 pb-12 sm:flex-row sm:items-end md:gap-10 md:px-8 md:pt-16 md:pb-16">
        <div className="w-36 shrink-0 overflow-hidden rounded-md shadow-2xl ring-1 shadow-black/60 ring-white/10 sm:w-48 md:w-60">
          <div className="aspect-[2/3]">
            <PlaceholderCover
              seed={title.slug}
              label={title.name}
              ratio="2:3"
            />
          </div>
        </div>

        <div className="min-w-0 max-w-2xl">
          <h1 className="font-heading text-4xl leading-[1.05] font-bold text-balance break-words md:text-6xl">
            {title.name}
          </h1>
          <div className="mt-4 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <span>
              {unit} {title.latestNumber}
            </span>
            {genre ? <Badge variant="secondary">{genre}</Badge> : null}
          </div>
          <p className="mt-4 line-clamp-3 max-w-prose text-base leading-relaxed text-foreground/85">
            {title.description}
          </p>
          <Link
            href={routes.title(title.slug)}
            className={cn(
              buttonVariants({ size: "lg" }),
              "mt-6 h-11 px-6 text-base",
            )}
          >
            {isVideo ? messages.home.watchNow : messages.home.readNow}
          </Link>
        </div>
      </div>
    </section>
  );
}
