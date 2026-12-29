import { lightStyle } from "@/components/light-style";
import type { CoverLight } from "@/lib/cover-light";

/** The colours of a cover behind a page header, like light from a screen. */
export function TitleBackdrop({
  title,
}: {
  title: { light: CoverLight | null };
}) {
  return (
    <div
      aria-hidden="true"
      className="absolute inset-x-0 -top-14 bottom-0 -z-10 overflow-hidden"
    >
      <div
        className="cover-light absolute inset-0"
        style={lightStyle(title.light)}
      />
      <div className="absolute inset-0 bg-gradient-to-t from-background via-background/55 to-background/10" />
      {/* Keeps the clear top bar readable. */}
      <div className="absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-background/80 to-transparent" />
    </div>
  );
}
