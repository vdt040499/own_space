import { ViewTransition } from "react";

/** The page itself: rises into place when it takes over from its skeleton. */
export function PageIn({ children }: { children: React.ReactNode }) {
  return (
    <ViewTransition enter="page-in" default="none">
      {children}
    </ViewTransition>
  );
}

/** A loading skeleton: fades out quickly to make room for the page. */
export function SkeletonOut({ children }: { children: React.ReactNode }) {
  return (
    <ViewTransition exit="page-out" default="none">
      {children}
    </ViewTransition>
  );
}
