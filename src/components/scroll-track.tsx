"use client";

import type { FocusEvent } from "react";

/**
 * Browsers leave a focused card alone once a small part of it shows, so Tab can
 * land on a card that is cut off. Bring the whole card in. Only for keyboard
 * focus: moving the row under a pressed mouse button would lose the click.
 */
function revealFocusedCard(event: FocusEvent<HTMLUListElement>) {
  if (!event.target.matches(":focus-visible")) return;
  event.target.scrollIntoView({ block: "nearest", inline: "nearest" });
}

/** A list that scrolls sideways and always shows the focused card in full. */
export function ScrollTrack({
  className,
  children,
}: {
  className: string;
  children: React.ReactNode;
}) {
  return (
    <ul onFocus={revealFocusedCard} className={`shelf ${className}`}>
      {children}
    </ul>
  );
}
