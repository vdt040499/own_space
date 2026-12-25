import { expect, type Page } from "@playwright/test";

/** Every history key starts like this, the shared account's and the others'. */
const PROGRESS_KEY_PREFIX = "os.progress.v";
/** Far enough into a page that a small scroll up stays on it. */
const INTO_PAGE_PX = 50;

type SavedPlace = { page: number; updatedAt: number };

/** What this browser has saved for a comic, or null. */
export function savedPlace(
  page: Page,
  slug: string,
): Promise<SavedPlace | null> {
  return page.evaluate(
    ([prefix, title]) => {
      const key = Object.keys(localStorage).find((name) =>
        name.startsWith(prefix!),
      );
      if (!key) return null;
      return JSON.parse(localStorage.getItem(key)!)[title!] ?? null;
    },
    [PROGRESS_KEY_PREFIX, slug],
  );
}

/** Scrolls the open chapter to a page, until the browser has saved that place. */
export async function scrollUntilSaved(
  page: Page,
  slug: string,
  position: number,
) {
  await expect(page.getByTestId("reader-page").first()).toBeVisible();
  // Again and again: a scroll before the page's JavaScript runs is not seen.
  await expect
    .poll(async () => {
      await page.locator(`#page-${position}`).evaluate((el, into) => {
        window.scrollBy(0, -1);
        el.scrollIntoView();
        window.scrollBy(0, into);
      }, INTO_PAGE_PX);
      return (await savedPlace(page, slug))?.page;
    })
    .toBe(position);
}
