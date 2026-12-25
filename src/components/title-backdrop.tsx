import { TitleCover } from "@/components/title-cover";

/** A cover blurred behind a page header, like light from a screen. Decorative. */
export function TitleBackdrop({
  title,
}: {
  title: { slug: string; name: string; coverKey: string | null };
}) {
  return (
    <div aria-hidden="true" className="absolute inset-0 -z-10 overflow-hidden">
      <TitleCover
        title={title}
        ratio="2:3"
        decorative
        className="scale-125 opacity-60 blur-3xl"
      />
      <div className="absolute inset-0 bg-gradient-to-t from-background via-background/70 to-background/20" />
    </div>
  );
}
