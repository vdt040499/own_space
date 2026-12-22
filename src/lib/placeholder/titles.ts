/** The fields a card needs. Phase 2 fills this from the database. */
export type CardTitle = {
  slug: string;
  name: string;
  type: "COMIC" | "VIDEO";
  /** Latest chapter (comic) or episode (video) number. */
  latestNumber: number;
  genres: string[];
};
