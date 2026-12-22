import { useId } from "react";
import { pickPalette } from "@/lib/cover-palette";
import { cn } from "@/lib/utils";

type CoverRatio = "2:3" | "16:9";

const VIEW_BOX: Record<CoverRatio, { w: number; h: number }> = {
  "2:3": { w: 200, h: 300 },
  "16:9": { w: 320, h: 180 },
};

type PlaceholderCoverProps = {
  /** Usually the title slug; picks a stable palette. */
  seed: string;
  /** Accessible name, usually the title name. */
  label: string;
  ratio: CoverRatio;
  className?: string;
};

/**
 * Original generated cover art: a poster-like gradient, a spotlight, two
 * panel cuts and the title's initial. Used until real covers are uploaded.
 */
export function PlaceholderCover({
  seed,
  label,
  ratio,
  className,
}: PlaceholderCoverProps) {
  const gradientId = useId();
  const palette = pickPalette(seed);
  const { w, h } = VIEW_BOX[ratio];
  const initial = label.trim().charAt(0).toLocaleUpperCase("vi") || "?";
  const isPortrait = ratio === "2:3";

  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`0 0 ${w} ${h}`}
      preserveAspectRatio="xMidYMid slice"
      className={cn("block h-full w-full", className)}
    >
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={palette.from} />
          <stop offset="100%" stopColor={palette.to} />
        </linearGradient>
      </defs>
      <rect width={w} height={h} fill={`url(#${gradientId})`} />
      <circle
        cx={w * 0.78}
        cy={h * 0.22}
        r={Math.min(w, h) * 0.34}
        fill={palette.ink}
        opacity="0.16"
      />
      <path
        d={`M0 ${h * 0.62} L${w} ${h * 0.48} M${w * 0.58} 0 L${w * 0.42} ${h * 0.55}`}
        stroke={palette.ink}
        strokeWidth="3"
        opacity="0.35"
        fill="none"
      />
      <text
        x={w * 0.08}
        y={h * 0.92}
        fill={palette.ink}
        fontSize={isPortrait ? h * 0.36 : h * 0.6}
        className="font-heading"
        fontWeight="700"
      >
        {initial}
      </text>
    </svg>
  );
}
