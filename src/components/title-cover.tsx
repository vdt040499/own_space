import { PlaceholderCover } from "@/components/placeholder-cover";
import { lightStyle } from "@/components/light-style";
import type { CoverLight } from "@/lib/cover-light";
import { titleImageUrl } from "@/lib/image-url";
import { cn } from "@/lib/utils";

type TitleCoverProps = {
  title: {
    slug: string;
    name: string;
    coverKey: string | null;
    /** Fills the box until the picture is there. */
    light?: CoverLight | null;
    /** Only the admin pages have such titles; their images are private. */
    ownerOnly?: boolean;
  };
  ratio: "2:3" | "16:9";
  /** True when the name is already in the text beside it, or for a backdrop. */
  decorative?: boolean;
  /** True for the picture that is on screen first. */
  priority?: boolean;
  /** Also tells React not to hold back the page for this picture. */
  onLoad?: () => void;
  className?: string;
};

/** The uploaded cover when there is one, otherwise the generated placeholder. */
export function TitleCover({
  title,
  ratio,
  decorative = false,
  priority = false,
  onLoad,
  className,
}: TitleCoverProps) {
  if (!title.coverKey) {
    return (
      <PlaceholderCover
        seed={title.slug}
        name={title.name}
        decorative={decorative}
        ratio={ratio}
        className={className}
      />
    );
  }
  return (
    // Covers are already-sized WebP files on the CDN; next/image's own
    // optimizer would only add a second hop in front of it.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={titleImageUrl(
        { ownerOnly: title.ownerOnly ?? false },
        title.coverKey,
      )}
      alt={decorative ? "" : title.name}
      loading={priority ? "eager" : "lazy"}
      fetchPriority={priority ? "high" : undefined}
      decoding="async"
      onLoad={onLoad}
      className={cn("cover-light size-full object-cover", className)}
      style={lightStyle(title.light)}
    />
  );
}
