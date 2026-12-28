import { TitleCover } from "@/components/title-cover";

/** A cover blurred behind a page header, like light from a screen. Decorative. */
export function TitleBackdrop({
  title,
}: {
  title: { slug: string; name: string; coverKey: string | null };
}) {
  return (
    <div
      aria-hidden="true"
      className="absolute inset-x-0 -top-14 bottom-0 -z-10 overflow-hidden"
    >
      <TitleCover
        title={title}
        ratio="2:3"
        decorative
        className="scale-125 opacity-90 blur-3xl brightness-60 saturate-150"
      />
      <div className="absolute inset-0 bg-gradient-to-t from-background via-background/55 to-background/10" />
      {/* Keeps the clear top bar readable. */}
      <div className="absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-background/80 to-transparent" />
    </div>
  );
}
