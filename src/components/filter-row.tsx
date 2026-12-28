"use client";

import { useEffect, useRef } from "react";

/** Filter chips on one line that swipes sideways, with the active one in view. */
export function FilterRow({
  label,
  children,
}: {
  /** Only when the element around it has no name of its own. */
  label?: string;
  children: React.ReactNode;
}) {
  const row = useRef<HTMLUListElement>(null);
  useEffect(() => {
    const el = row.current;
    const active = el?.querySelector<HTMLElement>("[aria-current]");
    if (!el || !active) return;
    // Not scrollIntoView(), which could also move the page.
    const { left, width } = active.getBoundingClientRect();
    const box = el.getBoundingClientRect();
    el.scrollLeft += left - box.left - (box.width - width) / 2;
  });
  return (
    <ul
      ref={row}
      aria-label={label}
      className="-mx-4 flex gap-2 overflow-x-auto px-4 py-1 [mask-image:linear-gradient(to_right,transparent,black_1rem,black_calc(100%-2.5rem),transparent)] [scrollbar-width:none] md:-mx-8 md:px-8"
    >
      {children}
    </ul>
  );
}
