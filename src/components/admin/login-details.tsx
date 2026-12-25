"use client";

import { Copy } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import type { LoginDetails as Details } from "@/lib/auth-schemas";
import { messages } from "@/messages/en";

const { peoplePage } = messages.admin;

/**
 * A password the site just made, with a button that copies everything a
 * friend needs as one chat message. Give it the password as `key`, so a newer
 * password does not still say "Copied."
 */
export function LoginDetails({
  details,
  siteUrl,
}: {
  details: Details;
  siteUrl: string;
}) {
  const [note, setNote] = useState<string | null>(null);

  async function copy() {
    try {
      // `clipboard` is missing on http pages and in some in-app browsers.
      await navigator.clipboard.writeText(
        [
          siteUrl,
          `${peoplePage.email}: ${details.email}`,
          `${peoplePage.password}: ${details.password}`,
        ].join("\n"),
      );
      setNote(peoplePage.copied);
    } catch {
      setNote(peoplePage.copyFailed);
    }
  }

  return (
    <div className="flex flex-col items-start gap-3 rounded-md border border-primary/60 bg-primary/10 p-4">
      <div role="status" className="flex max-w-full flex-col gap-1">
        <p className="text-sm font-medium break-words">
          {peoplePage.detailsFor} {details.name}
        </p>
        <p className="text-sm text-muted-foreground">
          {peoplePage.password}:{" "}
          <code
            data-testid="new-password"
            className="font-mono text-base break-all text-foreground select-all"
          >
            {details.password}
          </code>
        </p>
        <p className="text-xs text-muted-foreground">{peoplePage.shownOnce}</p>
      </div>
      <Button
        type="button"
        variant="outline"
        size="lg"
        onClick={copy}
        className="h-11 px-4"
      >
        <Copy aria-hidden="true" />
        {peoplePage.copy}
      </Button>
      <p role="status" className="text-sm text-muted-foreground empty:hidden">
        {note}
      </p>
    </div>
  );
}
