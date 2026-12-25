import Link from "next/link";
import { ERROR_CLASS } from "@/components/form-styles";
import type { AlbumChoice } from "@/lib/photo-review";
import { routes } from "@/lib/routes";
import { messages } from "@/messages/en";

/** What came of the last change: why it failed, or where a photo went. */
export function PhotoMessage({
  error,
  moved,
}: {
  error: string | null;
  moved: AlbumChoice | null;
}) {
  if (error) {
    return (
      <p role="alert" className={ERROR_CLASS}>
        {error}
      </p>
    );
  }
  if (!moved) return null;
  return (
    <p role="status" className="text-sm">
      {messages.admin.photos.review.moved}{" "}
      <Link
        href={routes.admin.title(moved.id)}
        className="font-medium break-words underline underline-offset-4"
      >
        {moved.name}
      </Link>
    </p>
  );
}
