import { Check, Circle } from "lucide-react";
import type { ChecklistKey } from "@/lib/publish-checklist";
import { messages } from "@/messages/en";

/** What a title still needs before it can be published. */
export function PublishChecklist({
  items,
}: {
  items: { key: ChecklistKey; done: boolean }[];
}) {
  const text = messages.admin.checklist;
  return (
    <ul aria-label={text.label} className="flex flex-col gap-2 text-sm">
      {items.map(({ key, done }) => {
        const Icon = done ? Check : Circle;
        return (
          <li key={key} className="flex items-center gap-2">
            <Icon
              className={
                done ? "size-4 text-success" : "size-4 text-muted-foreground"
              }
              aria-hidden="true"
            />
            <span className={done ? undefined : "text-muted-foreground"}>
              {text[key]}
            </span>
            <span
              className={
                done ? "sr-only" : "ml-auto text-xs text-muted-foreground"
              }
            >
              {done ? text.done : text.missing}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
