import { PlaceholderCover } from "@/components/placeholder-cover";
import { imageUrl } from "@/lib/image-url";
import { cn } from "@/lib/utils";

type TitleCoverProps = {
  title: { slug: string; name: string; coverKey: string | null };
  ratio: "2:3" | "16:9";
  className?: string;
};

/** The uploaded cover when there is one, otherwise the generated placeholder. */
export function TitleCover({ title, ratio, className }: TitleCoverProps) {
  if (!title.coverKey) {
    return (
      <PlaceholderCover
        seed={title.slug}
        label={title.name}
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
      src={imageUrl(title.coverKey)}
      alt={title.name}
      loading="lazy"
      decoding="async"
      className={cn("size-full object-cover", className)}
    />
  );
}
