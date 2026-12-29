import { CARD_ART_CLASS, CARD_BOX_CLASS } from "@/components/card-styles";
import { FlightLink, FlightStart } from "@/components/cover-flight";
import { FreshBadge } from "@/components/fresh-badge";
import { TitleCover } from "@/components/title-cover";
import { cardMeta, type CardTitle } from "@/lib/card-title";
import { toFlightTitle } from "@/lib/flight-title";
import { cn } from "@/lib/utils";
import { messages } from "@/messages/en";

/** A comic as a 2:3 poster with its name printed over the cover. */
export function PosterCard({
  title,
  size = "default",
  className,
}: {
  title: CardTitle;
  /** "large" is the lead card of a mosaic; "small" is the cards beside it. */
  size?: "small" | "default" | "large";
  className?: string;
}) {
  const meta = cardMeta(title, messages.title.chapter);
  const genre = title.genres[0];

  return (
    <FlightLink
      title={toFlightTitle(title)}
      data-card
      className={cn(
        "group press block scroll-mx-4 rounded-md outline-offset-4",
        className,
      )}
    >
      <div className={cn(CARD_BOX_CLASS, "aspect-[2/3]")}>
        <FlightStart>
          <div className="size-full">
            <TitleCover
              title={title}
              ratio="2:3"
              decorative
              className={CARD_ART_CLASS}
            />
          </div>
        </FlightStart>
        <FreshBadge
          fresh={title.fresh}
          className={cn(
            "absolute top-2 right-2",
            size === "small" && "top-1.5 right-1.5",
          )}
        />
        {/* The shade belongs to the text, so the text is always on its dark part. */}
        <div
          className={cn(
            "absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/95 via-black/75 to-transparent text-white",
            size === "small" ? "p-2 pt-10" : "p-3 pt-14",
            size === "large" && "md:p-5 md:pt-20",
          )}
        >
          <p
            data-card-name
            className={cn(
              "line-clamp-2 font-semibold",
              size === "small" && "text-xs leading-snug",
              size === "default" && "text-sm leading-snug",
              size === "large" &&
                "font-heading text-xl leading-tight md:text-2xl",
            )}
          >
            {title.name}
          </p>
          <p
            className={cn(
              "mt-1 flex gap-x-1 overflow-hidden text-white/80",
              size === "small" ? "text-[11px]" : "text-xs",
            )}
          >
            {meta ? (
              <span data-card-meta className="whitespace-nowrap">
                {meta}
              </span>
            ) : null}
            {genre && size !== "small" ? (
              <span className="truncate">
                {meta ? "· " : null}
                {genre}
              </span>
            ) : null}
          </p>
        </div>
      </div>
    </FlightLink>
  );
}
