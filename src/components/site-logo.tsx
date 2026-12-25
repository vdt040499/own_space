import {
  LOGO_CORNER_WIDTH,
  LOGO_PANELS,
  LOGO_TILE,
  LOGO_VIEW_BOX,
} from "@/lib/logo";
import { cn } from "@/lib/utils";

const PANEL_CLASS = {
  foreground: "fill-foreground stroke-foreground",
  primary: "fill-primary stroke-primary",
} as const;

/** The logo. Hidden from screen readers: the site's name is always beside it. */
export function SiteLogo({ className }: { className?: string }) {
  return (
    <svg
      viewBox={LOGO_VIEW_BOX}
      aria-hidden="true"
      data-testid="site-logo"
      className={cn("size-7 shrink-0", className)}
    >
      <rect {...LOGO_TILE} className="fill-secondary" />
      <g strokeWidth={LOGO_CORNER_WIDTH} strokeLinejoin="round">
        {LOGO_PANELS.map(({ d, color }) => (
          <path key={d} d={d} className={PANEL_CLASS[color]} />
        ))}
      </g>
    </svg>
  );
}
