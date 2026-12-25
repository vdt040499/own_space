import { useId } from "react";
import {
  pickComposition,
  pickPalette,
  type CoverComposition,
} from "@/lib/cover-palette";
import { cn } from "@/lib/utils";

type CoverRatio = "2:3" | "16:9";

const VIEW_BOX: Record<CoverRatio, { w: number; h: number }> = {
  "2:3": { w: 200, h: 300 },
  "16:9": { w: 320, h: 180 },
};

const SUNBURST_RAYS = 12;

type ArtProps = { w: number; h: number; ink: string; id: string };

/** A lamp in the corner and two panel cuts. */
function Spotlight({ w, h, ink }: ArtProps) {
  return (
    <>
      <circle
        cx={w * 0.78}
        cy={h * 0.3}
        r={Math.min(w, h) * 0.36}
        fill={ink}
        opacity="0.18"
      />
      <path
        d={`M0 ${h * 0.7} L${w} ${h * 0.54} M${w * 0.62} 0 L${w * 0.46} ${h * 0.62}`}
        stroke={ink}
        strokeWidth="3"
        opacity="0.35"
        fill="none"
      />
    </>
  );
}

/** Printed comic dots, fading out towards the top. */
function Halftone({ w, h, ink, id }: ArtProps) {
  return (
    <>
      <defs>
        <pattern
          id={`${id}-dots`}
          width="14"
          height="14"
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(30)"
        >
          <circle cx="7" cy="7" r="3.6" fill={ink} />
        </pattern>
        <linearGradient id={`${id}-fade`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="15%" stopColor="#fff" stopOpacity="0" />
          <stop offset="100%" stopColor="#fff" stopOpacity="0.55" />
        </linearGradient>
        <mask id={`${id}-mask`}>
          <rect width={w} height={h} fill={`url(#${id}-fade)`} />
        </mask>
      </defs>
      <rect
        width={w}
        height={h}
        fill={`url(#${id}-dots)`}
        mask={`url(#${id}-mask)`}
      />
    </>
  );
}

/** Rays from a point low in the picture. */
function Sunburst({ w, h, ink }: ArtProps) {
  const cx = w * 0.62;
  const cy = h * 0.72;
  const reach = w + h;
  const rays = Array.from({ length: SUNBURST_RAYS }, (_, i) => {
    const point = (turn: number) => {
      const angle = (turn / SUNBURST_RAYS) * Math.PI * 2;
      // Fixed decimals: server and browser must print the same numbers.
      return `${(cx + Math.cos(angle) * reach).toFixed(1)} ${(cy + Math.sin(angle) * reach).toFixed(1)}`;
    };
    return `M${cx} ${cy} L${point(i)} L${point(i + 0.5)} Z`;
  });
  return (
    <>
      <path d={rays.join(" ")} fill={ink} opacity="0.14" />
      <circle
        cx={cx}
        cy={cy}
        r={Math.min(w, h) * 0.2}
        fill={ink}
        opacity="0.3"
      />
    </>
  );
}

/** A comic page seen from far away: slanted panels with gutters. */
function Panels({ w, h, ink }: ArtProps) {
  return (
    <g fill={ink}>
      <path
        d={`M${w * 0.42} ${h * 0.06} H${w * 0.94} V${h * 0.4} L${w * 0.36} ${h * 0.46} Z`}
        opacity="0.2"
      />
      <path
        d={`M${w * 0.06} ${h * 0.54} L${w * 0.5} ${h * 0.49} V${h * 0.94} H${w * 0.06} Z`}
        opacity="0.12"
      />
      <path
        d={`M${w * 0.55} ${h * 0.485} L${w * 0.94} ${h * 0.445} V${h * 0.94} H${w * 0.55} Z`}
        opacity="0.28"
      />
    </g>
  );
}

const ART: Record<CoverComposition, (props: ArtProps) => React.ReactNode> = {
  spotlight: Spotlight,
  halftone: Halftone,
  sunburst: Sunburst,
  panels: Panels,
};

type PlaceholderCoverProps = {
  /** Usually the title slug; picks a stable palette and drawing. */
  seed: string;
  /** Usually the title name; its first letter is drawn on the cover. */
  name: string;
  /** Hides the picture from screen readers. */
  decorative?: boolean;
  ratio: CoverRatio;
  className?: string;
};

/**
 * Original generated cover art: a poster-like gradient, one of a few drawings
 * and the title's initial. Used until a real cover is uploaded.
 */
export function PlaceholderCover({
  seed,
  name,
  decorative = false,
  ratio,
  className,
}: PlaceholderCoverProps) {
  const id = useId();
  const palette = pickPalette(seed);
  const Art = ART[pickComposition(seed)];
  const { w, h } = VIEW_BOX[ratio];
  const initial = name.trim().charAt(0).toUpperCase() || "?";
  const initialSize = Math.min(w, h) * 0.42;

  return (
    <svg
      {...(decorative
        ? { "aria-hidden": true }
        : { role: "img", "aria-label": name })}
      viewBox={`0 0 ${w} ${h}`}
      preserveAspectRatio="xMidYMid slice"
      className={cn("block h-full w-full", className)}
    >
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={palette.from} />
          <stop offset="100%" stopColor={palette.to} />
        </linearGradient>
      </defs>
      <rect width={w} height={h} fill={`url(#${id})`} />
      <Art w={w} h={h} ink={palette.ink} id={id} />
      {/* Top left, so the name printed over the bottom of a card never hits it. */}
      <text
        x={w * 0.08}
        y={h * 0.06 + initialSize * 0.8}
        fill={palette.ink}
        fontSize={initialSize}
        className="font-heading"
        fontWeight="700"
      >
        {initial}
      </text>
    </svg>
  );
}
