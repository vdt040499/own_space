/** Shared field styles for the admin and login forms, which sit on a card. */
export const INPUT_CLASS =
  "h-11 w-full rounded-md border border-border bg-background px-3 text-base text-foreground focus-visible:outline-2 focus-visible:outline-ring";
export const TEXTAREA_CLASS =
  "min-h-28 w-full rounded-md border border-border bg-background px-3 py-2 text-base text-foreground focus-visible:outline-2 focus-visible:outline-ring";
export const LABEL_CLASS = "flex flex-col gap-1.5 text-sm";
export const ERROR_CLASS = "text-sm text-destructive";
/** A file picker as a dashed box with a real button in it. */
export const FILE_INPUT_CLASS =
  "block w-full cursor-pointer rounded-md border border-dashed border-border bg-background p-2 text-sm text-muted-foreground file:mr-3 file:h-9 file:cursor-pointer file:rounded-md file:border-0 file:bg-secondary file:px-3 file:text-sm file:font-medium file:text-foreground hover:border-primary/60 disabled:cursor-not-allowed disabled:opacity-60";
/** A choice shown as a pill; the real radio or checkbox stays inside it. */
export const PILL_CLASS =
  "flex h-9 cursor-pointer items-center gap-2 rounded-full border border-border px-3.5 text-sm text-muted-foreground has-checked:border-primary has-checked:bg-primary/15 has-checked:text-foreground has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring";
/** The radio or checkbox itself, in the accent colour. */
export const CHECK_CLASS = "accent-primary outline-none";
