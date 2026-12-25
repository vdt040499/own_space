import type { TitleTypeValue } from "./title-type";

export type ChecklistKey =
  "rightsNote" | "ageRating" | "category" | "file" | "photos";

/**
 * What the admin still has to do before a title can be published. It mirrors
 * the rule in `setTitlePublished`, which stays the one that decides.
 */
export function publishChecklist(title: {
  type: TitleTypeValue;
  rightsNote: string | null;
  ageRating: string | null;
  categoryId: string | null;
  video: { status: string; bunnyVideoId: string | null } | null;
  photos: readonly { status: string }[];
}): { key: ChecklistKey; done: boolean }[] {
  const common = [
    { key: "rightsNote" as const, done: Boolean(title.rightsNote?.trim()) },
    { key: "ageRating" as const, done: Boolean(title.ageRating) },
  ];
  if (title.type === "COMIC") return common;
  if (title.type === "ALBUM") {
    const done = title.photos.some((photo) => photo.status === "READY");
    return [...common, { key: "photos", done }];
  }
  return [
    ...common,
    { key: "category", done: Boolean(title.categoryId) },
    {
      key: "file",
      done:
        title.video?.status === "READY" && Boolean(title.video.bunnyVideoId),
    },
  ];
}
