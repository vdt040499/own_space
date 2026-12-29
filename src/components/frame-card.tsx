import { CARD_ART_CLASS, CARD_BOX_CLASS } from "@/components/card-styles";
import { FlightLink } from "@/components/cover-flight";
import { FrameArt } from "@/components/frame-art";
import { FreshBadge } from "@/components/fresh-badge";
import { TYPE_ICONS } from "@/components/type-icons";
import { cardMeta, type CardTitle } from "@/lib/card-title";
import { countLabel } from "@/lib/count-label";
import { toFlightTitle } from "@/lib/flight-title";
import { formatDuration } from "@/lib/format-duration";
import { cn } from "@/lib/utils";
import { messages } from "@/messages/en";

/** Small label printed on the picture, readable on any cover. */
const ON_ART_CLASS =
  "absolute bottom-2 flex items-center gap-1 rounded-sm bg-black/80 px-1.5 py-0.5 text-[11px] leading-4 font-medium text-white tabular-nums";

/** How long a video is, or how many photos an album has. */
function sizeLabel({ durationSec, photoCount }: CardTitle): string | null {
  if (durationSec) return formatDuration(durationSec);
  return photoCount ? countLabel(photoCount, messages.title.photoCount) : null;
}

type FrameCardProps = {
  title: CardTitle;
  /** Overrides the link target (e.g. the page where reading stopped). */
  href?: string;
  /** Replaces the usual line under the name. */
  meta?: string;
  /** Says what it is; for rows that hold more than one type. */
  showType?: boolean;
  /** How much of the chapter is read, 1 to 100; null when not known. */
  percent?: number | null;
  className?: string;
};

/** Any title as a 16:9 frame with its name below. */
export function FrameCard({
  title,
  href,
  meta,
  showType = false,
  percent = null,
  className,
}: FrameCardProps) {
  const TypeIcon = TYPE_ICONS[title.type];
  const genre = title.genres[0];
  const size = sizeLabel(title);
  // What is on the picture is not repeated in the line below.
  const line = meta ?? (size ? null : cardMeta(title, messages.title.chapter));

  return (
    <FlightLink
      title={toFlightTitle(title)}
      href={href}
      data-card
      className={cn(
        "group press block scroll-mx-4 rounded-md outline-offset-4",
        className,
      )}
    >
      <div className={cn(CARD_BOX_CLASS, "aspect-video")}>
        <FrameArt title={title} posterAt="right" className={CARD_ART_CLASS} />
        <FreshBadge fresh={title.fresh} className="absolute top-2 left-2" />
        {showType ? (
          <span className={cn(ON_ART_CLASS, "left-2")}>
            <TypeIcon className="size-3" aria-hidden="true" />
            {messages.card.type[title.type]}
          </span>
        ) : null}
        {size ? (
          <span className={cn(ON_ART_CLASS, "right-2")}>{size}</span>
        ) : null}
        {percent !== null ? (
          <progress
            value={percent}
            max={100}
            aria-label={messages.card.progress}
            className="absolute inset-x-0 bottom-0 h-1 w-full appearance-none bg-white/25 [&::-moz-progress-bar]:bg-primary [&::-webkit-progress-bar]:bg-transparent [&::-webkit-progress-value]:bg-primary"
          />
        ) : null}
      </div>
      <p
        data-card-name
        className="mt-2 line-clamp-2 text-sm leading-snug font-medium text-foreground group-hover:text-primary"
      >
        {title.name}
      </p>
      <p className="mt-1 flex gap-x-1 overflow-hidden text-xs text-muted-foreground">
        {line ? (
          <span data-card-meta className="whitespace-nowrap">
            {line}
          </span>
        ) : null}
        {genre ? (
          <span className="truncate">
            {line ? "· " : null}
            {genre}
          </span>
        ) : null}
      </p>
    </FlightLink>
  );
}
