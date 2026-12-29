import type { CardTitle } from "./card-title";

/** What a tapped card tells the skeleton of its page. */
export type FlightTitle = Pick<
  CardTitle,
  "slug" | "name" | "type" | "coverKey" | "light" | "photoCount"
>;

/** Leaves out the rest of a card, because this is sent once more per card. */
export function toFlightTitle(title: FlightTitle): FlightTitle {
  const { slug, name, type, coverKey, light, photoCount } = title;
  return { slug, name, type, coverKey, light, photoCount };
}
