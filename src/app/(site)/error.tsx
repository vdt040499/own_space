"use client";

import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { messages } from "@/messages/vi";

/** Route error boundary (Next.js 16 passes `retry`, not `reset`). */
export default function ErrorPage({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  useEffect(() => {
    // Runs in the browser, where the server's JSON log does not exist.
    // eslint-disable-next-line no-console
    console.error(error);
  }, [error]);

  return (
    <div
      role="alert"
      className="mx-auto flex max-w-md flex-col items-center gap-4 px-4 py-24 text-center"
    >
      <p className="text-base">{messages.error.title}</p>
      <Button onClick={() => retry()}>{messages.error.retry}</Button>
    </div>
  );
}
