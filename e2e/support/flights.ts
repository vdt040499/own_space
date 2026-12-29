import type { Page } from "@playwright/test";

type Size = { width: number; height: number };
/** One cover on its way, as the browser runs it. */
export type SeenFlight = { from: Size; to: Size; startMs: number };
/** What the skeleton of a title page showed. Places count from the page's top. */
export type SeenSkeleton = {
  text: string;
  cover: string | null;
  coverTop: number | null;
  nameTop: number | null;
};
type Seen = {
  flights: SeenFlight[];
  skeletons: SeenSkeleton[];
  /** When the page itself was there, counted from the tap. */
  pageMs: number | null;
};

/** Runs in the page, before its own scripts. */
function record() {
  const seen: Seen = { flights: [], skeletons: [], pageMs: null };
  let tappedAt = 0;
  Object.assign(window, { seen });
  window.addEventListener("click", () => (tappedAt = performance.now()), true);

  const start = document.startViewTransition?.bind(document);
  if (start) {
    document.startViewTransition = (update) => {
      const transition = start(update);
      transition.ready.then(
        () => {
          for (const { effect } of document.getAnimations()) {
            if (!(effect instanceof KeyframeEffect)) continue;
            if (!effect.pseudoElement?.includes("group(cover-")) continue;
            const frames = effect.getKeyframes();
            const size = (frame: ComputedKeyframe | undefined): Size => ({
              width: parseFloat(String(frame?.width)),
              height: parseFloat(String(frame?.height)),
            });
            seen.flights.push({
              from: size(frames[0]),
              to: size(frames.at(-1)),
              startMs: Math.round(performance.now() - tappedAt),
            });
          }
        },
        () => {},
      );
      return transition;
    };
  }

  new MutationObserver(() => {
    const headings = [...document.querySelectorAll("article h1")];
    if (headings.some((heading) => heading.checkVisibility())) {
      seen.pageMs ??= Math.round(performance.now() - tappedAt);
    }
    const top = document.querySelector("main")?.getBoundingClientRect().top;
    for (const status of document.querySelectorAll("main [role=status]")) {
      if (!status.checkVisibility() || top === undefined) continue;
      const cover = status.querySelector("img, svg");
      const name = status.querySelector("p");
      const place = (element: Element | null) =>
        element ? Math.round(element.getBoundingClientRect().top - top) : null;
      const now: SeenSkeleton = {
        text: status.textContent ?? "",
        cover: status.querySelector("img")?.src ?? null,
        coverTop: place(cover),
        nameTop: place(name),
      };
      const last = seen.skeletons.at(-1);
      if (JSON.stringify(last) !== JSON.stringify(now)) {
        seen.skeletons.push(now);
      }
    }
  }).observe(document, { childList: true, subtree: true, attributes: true });
}

/** Writes down every flight and every skeleton from now on. */
export const recordFlights = (page: Page) => page.addInitScript(record);

export const seenSoFar = (page: Page) =>
  page.evaluate(() => (window as unknown as { seen: Seen }).seen);

export const forgetSeen = (page: Page) =>
  page.evaluate(() => {
    const { seen } = window as unknown as { seen: Seen };
    seen.flights.length = 0;
    seen.skeletons.length = 0;
    seen.pageMs = null;
  });
