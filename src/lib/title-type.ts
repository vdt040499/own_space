/** The kinds of title, as in the database's `TitleType`. */
export const TITLE_TYPES = ["COMIC", "VIDEO", "ALBUM"] as const;
export type TitleTypeValue = (typeof TITLE_TYPES)[number];
