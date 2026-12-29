import { FlightStart } from "@/components/cover-flight";
import { lightStyle } from "@/components/light-style";
import { TitleCover } from "@/components/title-cover";
import type { CardTitle } from "@/lib/card-title";
import { cn } from "@/lib/utils";

/** Grid of an album's frame, by the number of photos beside the cover. */
const COLLAGE_CLASS = ["grid-cols-1", "grid-cols-2", "grid-cols-3 grid-rows-2"];

/**
 * Any cover in a 16:9 frame: a video's thumbnail fills it, a comic's poster
 * stands uncropped in front of its own colours, and an album shows its
 * cover with two more photos. This is what lets all types share a row. The
 * parent gives the box: `relative`, 16:9 and `overflow-hidden`.
 */
export function FrameArt({
  title,
  posterAt = "center",
  className,
}: {
  title: Pick<
    CardTitle,
    "slug" | "name" | "type" | "coverKey" | "previewKeys" | "light"
  > & {
    ownerOnly?: boolean;
  };
  /** "right" leaves room for labels on the left of the frame. */
  posterAt?: "center" | "right";
  className?: string;
}) {
  if (title.type === "VIDEO") {
    return (
      <FlightStart>
        <div className="size-full">
          <TitleCover
            title={title}
            ratio="16:9"
            decorative
            className={className}
          />
        </div>
      </FlightStart>
    );
  }
  if (title.type === "ALBUM") {
    const { previewKeys } = title;
    return (
      <div
        className={cn(
          "grid size-full gap-0.5",
          COLLAGE_CLASS[previewKeys.length],
          className,
        )}
      >
        <TitleCover
          title={title}
          ratio="16:9"
          decorative
          className={
            previewKeys.length === 2 ? "col-span-2 row-span-2" : undefined
          }
        />
        {previewKeys.map((coverKey) => (
          <TitleCover
            key={coverKey}
            title={{ ...title, coverKey }}
            ratio="16:9"
            decorative
          />
        ))}
      </div>
    );
  }
  return (
    <div
      className={cn("cover-light relative size-full", className)}
      style={lightStyle(title.light)}
    >
      <FlightStart>
        <div
          className={cn(
            "absolute inset-y-[6%] aspect-[2/3] overflow-hidden rounded-sm shadow-lg ring-1 shadow-black/60 ring-white/15",
            posterAt === "center" ? "left-1/2 -translate-x-1/2" : "right-[6%]",
          )}
        >
          <TitleCover title={title} ratio="2:3" decorative />
        </div>
      </FlightStart>
    </div>
  );
}
