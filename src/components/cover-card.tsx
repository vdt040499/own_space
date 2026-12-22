import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { TitleCover } from "@/components/title-cover";
import type { CardTitle } from "@/lib/card-title";
import { routes } from "@/lib/routes";
import { cn } from "@/lib/utils";
import { messages } from "@/messages/vi";

type CardProps = {
  title: CardTitle;
  /** Overrides the link target (e.g. "continue reading" cards). */
  href?: string;
  className?: string;
};

/** Shared card body: the cover box differs by ratio, the text block does not. */
function CardLink({
  title,
  href,
  className,
  ratio,
}: CardProps & { ratio: "2:3" | "16:9" }) {
  const unit =
    title.type === "VIDEO" ? messages.title.episode : messages.title.chapter;
  const genre = title.genres[0];

  return (
    <Link
      href={href ?? routes.title(title.slug)}
      data-card
      className={cn(
        "group block scroll-mx-4 rounded-md outline-offset-4",
        className,
      )}
    >
      <div
        className={cn(
          "overflow-hidden rounded-md bg-card ring-1 ring-border transition-[filter,box-shadow] duration-200 group-hover:ring-primary/60 group-hover:brightness-110 motion-reduce:transition-none",
          ratio === "2:3" ? "aspect-[2/3]" : "aspect-video",
        )}
      >
        <TitleCover title={title} ratio={ratio} />
      </div>
      <p
        data-card-name
        className="mt-2 line-clamp-2 text-sm leading-snug font-medium text-foreground"
      >
        {title.name}
      </p>
      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
        {title.latestNumber !== null ? (
          <span className="whitespace-nowrap">
            {unit} {title.latestNumber}
          </span>
        ) : null}
        {genre ? <Badge variant="secondary">{genre}</Badge> : null}
      </div>
    </Link>
  );
}

/** Comic card with a 2:3 cover. */
export function CoverCard(props: CardProps) {
  return <CardLink {...props} ratio="2:3" />;
}

/** Video card with a 16:9 thumbnail. */
export function VideoCard(props: CardProps) {
  return <CardLink {...props} ratio="16:9" />;
}
