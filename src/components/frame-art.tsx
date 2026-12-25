import { TitleCover } from "@/components/title-cover";
import { cn } from "@/lib/utils";

/**
 * Any cover in a 16:9 frame, uncropped where it matters: a video's thumbnail
 * fills the frame, and a comic's poster stands in front of its own blurred
 * colours. This is what lets comics and videos share a row. The parent gives
 * the box: `relative`, 16:9 and `overflow-hidden`.
 */
export function FrameArt({
  title,
  posterAt = "center",
  className,
}: {
  title: {
    slug: string;
    name: string;
    type: "COMIC" | "VIDEO";
    coverKey: string | null;
  };
  /** "right" leaves room for labels on the left of the frame. */
  posterAt?: "center" | "right";
  className?: string;
}) {
  if (title.type === "VIDEO") {
    return (
      <TitleCover title={title} ratio="16:9" decorative className={className} />
    );
  }
  return (
    <div className={cn("relative size-full", className)}>
      <TitleCover
        title={title}
        ratio="2:3"
        decorative
        className="scale-125 opacity-60 blur-lg"
      />
      <div
        className={cn(
          "absolute inset-y-[6%] aspect-[2/3] overflow-hidden rounded-sm shadow-lg ring-1 shadow-black/60 ring-white/15",
          posterAt === "center" ? "left-1/2 -translate-x-1/2" : "right-[6%]",
        )}
      >
        <TitleCover title={title} ratio="2:3" decorative />
      </div>
    </div>
  );
}
