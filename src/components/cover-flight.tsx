"use client";

import Link from "next/link";
import { useSyncExternalStore, type ComponentProps } from "react";
import type { FlightTitle } from "@/lib/flight-title";
import { routes } from "@/lib/routes";

/** The card tapped last. */
type Flight = { title: FlightTitle };

/** In the memory of this tab only. The server never sets it. */
let lastFlight: Flight | null = null;

const getFlight = () => lastFlight;
const getServerFlight = () => null;
/** Nobody has to hear about a tap: the page it opens renders after it. */
const subscribe = () => () => {};

/** The last tapped card, if it was one of this title. */
export function useFlight(slug: string): Flight | null {
  const flight = useSyncExternalStore(subscribe, getFlight, getServerFlight);
  return flight?.title.slug === slug ? flight : null;
}

/**
 * A link to a title that hands its cover, name and light to the next page.
 */
export function FlightLink({
  title,
  href,
  ...props
}: { title: FlightTitle; href?: string } & Omit<
  ComponentProps<typeof Link>,
  "href" | "title" | "onNavigate"
>) {
  const page = routes.title(title.slug);
  return (
    <Link
      {...props}
      href={href ?? page}
      onNavigate={() => {
        // Not for a card that opens the reader.
        if (!href || href === page) lastFlight = { title };
      }}
    />
  );
}
