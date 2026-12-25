export type ChecklistKey = "rightsNote" | "ageRating" | "category" | "file";

/**
 * What the admin still has to do before a title can be published. It mirrors
 * the rule in `setTitlePublished`, which stays the one that decides.
 */
export function publishChecklist(title: {
  type: "COMIC" | "VIDEO";
  rightsNote: string | null;
  ageRating: string | null;
  categoryId: string | null;
  video: { status: string; bunnyVideoId: string | null } | null;
}): { key: ChecklistKey; done: boolean }[] {
  const common = [
    { key: "rightsNote" as const, done: Boolean(title.rightsNote?.trim()) },
    { key: "ageRating" as const, done: Boolean(title.ageRating) },
  ];
  if (title.type === "COMIC") return common;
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
