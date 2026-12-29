"use client";

import Link from "next/link";
import {
  createContext,
  useContext,
  useId,
  useSyncExternalStore,
  ViewTransition,
  type ComponentProps,
  type ReactNode,
} from "react";
import type { FlightTitle } from "@/lib/flight-title";
import { routes } from "@/lib/routes";
import { cn } from "@/lib/utils";

/** The card tapped last, and the name its picture has on the page. */
type Flight = { name: string; title: FlightTitle };

/** In the memory of this tab only. The server never sets it. */
let lastFlight: Flight | null = null;

const getFlight = () => lastFlight;
const getServerFlight = () => null;
/** Nobody has to hear about a tap: the page it opens renders after it. */
const subscribe = () => () => {};

const FlightName = createContext<string | undefined>(undefined);

/** The last tapped card, if it was one of this title. */
export function useFlight(slug: string): Flight | null {
  const flight = useSyncExternalStore(subscribe, getFlight, getServerFlight);
  return flight?.title.slug === slug ? flight : null;
}

/**
 * A link to a title that hands its cover, name and light to the next page.
 * Put the picture that should fly into a `FlightStart`; without one, they are
 * only there at once.
 */
export function FlightLink({
  title,
  href,
  ...props
}: { title: FlightTitle; href?: string } & Omit<
  ComponentProps<typeof Link>,
  "href" | "title" | "onNavigate"
>) {
  // Of this card, not of the title: a title can stand in two rows of a page.
  const name = `cover-${useId().replace(/[^\w-]/g, "")}`;
  const page = routes.title(title.slug);
  return (
    <FlightName value={name}>
      <Link
        {...props}
        href={href ?? page}
        onNavigate={() => {
          // Not for a card that opens the reader.
          if (!href || href === page) lastFlight = { name, title };
        }}
      />
    </FlightName>
  );
}

/** The picture of a card. Takes one element. */
export function FlightStart({ children }: { children: ReactNode }) {
  return (
    <ViewTransition
      name={useContext(FlightName)}
      share="cover-fly"
      default="none"
    >
      {children}
    </ViewTransition>
  );
}

/** The place of the cover on the page of a title, and in its skeleton. */
export function FlightEnd({
  slug,
  landing = false,
  className,
  children,
}: {
  slug: string;
  /** Lets the cover tilt into place when it did not fly. */
  landing?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const flight = useFlight(slug);
  return (
    <ViewTransition name={flight?.name} share="cover-fly" default="none">
      <div className={cn(className, landing && !flight && "cover-land")}>
        {children}
      </div>
    </ViewTransition>
  );
}
