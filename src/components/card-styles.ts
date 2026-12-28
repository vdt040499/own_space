/** The picture box of every card: same edge, same hover, in both shapes. */
export const CARD_BOX_CLASS =
  "relative overflow-hidden rounded-md bg-card ring-1 ring-white/10 transition-[box-shadow,translate] duration-300 ease-[var(--ease-soft)] group-hover:shadow-xl group-hover:shadow-black/60 group-hover:ring-2 group-hover:ring-primary/70 pointer-fine:group-hover:-translate-y-1 motion-reduce:transition-none motion-reduce:group-hover:translate-y-0";

/** The picture inside the box grows a little on hover. */
export const CARD_ART_CLASS =
  "transition-[scale] duration-500 ease-[var(--ease-soft)] group-hover:scale-[1.07] motion-reduce:transition-none motion-reduce:group-hover:scale-100";
