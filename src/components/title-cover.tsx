import { PlaceholderCover } from "@/components/placeholder-cover";
import { titleImageUrl } from "@/lib/image-url";
import { cn } from "@/lib/utils";

type TitleCoverProps = {
  title: {
    slug: string;
    name: string;
    coverKey: string | null;
    /** Only the admin pages have such titles; their images are private. */
    ownerOnly?: boolean;
  };
  ratio: "2:3" | "16:9";
  /** True when the name is already in the text beside it, or for a backdrop. */
  decorative?: boolean;
  /** True for the picture that is on screen first. */
  priority?: boolean;
  className?: string;
};

/** The uploaded cover when there is one, otherwise the generated placeholder. */
export function TitleCover({
  title,
  ratio,
  decorative = false,
  priority = false,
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
      className={cn("size-full object-cover", className)}
    />
  );
}
