/** An album that a photo can be moved to. */
export type AlbumChoice = {
  id: string;
  name: string;
  published: boolean;
  /** Photos in any status: all of them count towards the limit. */
  photoCount: number;
};
