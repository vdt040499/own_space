"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { suggestNames } from "@/lib/title-names";
import { messages } from "@/messages/en";

const text = messages.admin.nameIdeas;
const SHOWN = 5;

/**
 * Names to pick from for a new video. Only render it after a click: the order
 * is random, so the server and the browser would not agree on it.
 */
export function NameIdeas({
  slugs,
  taken,
  name,
  onPick,
}: {
  /** The chosen genres and category. */
  slugs: string[];
  taken: ReadonlySet<string>;
  /** What the name field holds now. */
  name: string;
  onPick: (name: string) => void;
}) {
  const [seed] = useState(() => Math.random());
  const [start, setStart] = useState(0);
  const { names, matched } = suggestNames(slugs, taken, seed);
  if (names.length === 0) return null;

  const shown = Array.from(
    { length: Math.min(SHOWN, names.length) },
    (_, i) => names[(start + i) % names.length]!,
  );
  return (
    <section
      aria-labelledby="name-ideas"
      className="flex flex-col items-start gap-2 text-sm"
    >
      <h3 id="name-ideas">{text.heading}</h3>
      <p className="text-muted-foreground">
        {slugs.length > 0 && !matched ? text.noMatch : text.hint}
      </p>
      <ul className="flex flex-wrap gap-2">
        {shown.map((idea) => (
          <li key={idea}>
            <button
              type="button"
              aria-pressed={idea === name}
              onClick={() => onPick(idea)}
              className="min-h-9 cursor-pointer rounded-full border border-border px-3.5 py-1.5 text-left text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring aria-pressed:border-primary aria-pressed:bg-primary/15 aria-pressed:text-foreground"
            >
              {idea}
            </button>
          </li>
        ))}
      </ul>
      <Button
        type="button"
        variant="outline"
        onClick={() => setStart((start + SHOWN) % names.length)}
      >
        {text.more}
      </Button>
    </section>
  );
}
