import { expect, test, type Page } from "@playwright/test";
import { messages } from "../src/messages/en";
import { savedPlace, scrollUntilSaved } from "./support/reading";

const LONG = "/titles/the-last-lighthouse-keeper/chapters/12";
const LONG_PAGES = 60;
const PROGRESS_KEY = "os.progress.v1";
const WIDTH_KEY = "os.reader.width.v1";

/** Chrome's "Fast 4G"-like profile. */
const FAST_4G = {
  offline: false,
  latency: 150,
  downloadThroughput: (1.6 * 1024 * 1024) / 8,
  uploadThroughput: (750 * 1024) / 8,
};
const CLS_BUDGET = 0.01;

const pages = (page: Page) => page.getByTestId("reader-page");

async function scrollToPage(page: Page, position: number) {
  await page.locator(`#page-${position}`).scrollIntoViewIfNeeded();
}

test("every page has its size and nothing scrolls sideways", async ({
  page,
}) => {
  await page.goto(LONG);
  await expect(pages(page)).toHaveCount(LONG_PAGES);
  const sizes = await pages(page)
    .locator("img")
    .evaluateAll((imgs) =>
      imgs.map((img) => [
        img.getAttribute("width"),
        img.getAttribute("height"),
      ]),
    );
  expect(sizes.every(([w, h]) => w === "800" && Number(h) >= 1100)).toBe(true);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});

test("scrolling a 60-page chapter on 4G does not shift the layout", async ({
  page,
}) => {
  await page.addInitScript(() => {
    (window as unknown as { __cls: number }).__cls = 0;
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        const shift = entry as PerformanceEntry & {
          value: number;
          hadRecentInput: boolean;
        };
        if (!shift.hadRecentInput) {
          (window as unknown as { __cls: number }).__cls += shift.value;
        }
      }
    }).observe({ type: "layout-shift", buffered: true });
  });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Network.emulateNetworkConditions", FAST_4G);

  await page.goto(LONG);
  await expect(pages(page)).toHaveCount(LONG_PAGES);
  const viewport = page.viewportSize()!.height;
  const total = await page.evaluate(() => document.body.scrollHeight);
  for (let y = 0; y < total; y += viewport) {
    await page.evaluate((top) => window.scrollTo(0, top), y);
    await page.waitForTimeout(150);
  }
  const cls = await page.evaluate(
    () => (window as unknown as { __cls: number }).__cls,
  );
  test.info().annotations.push({ type: "cls", description: String(cls) });
  expect(cls).toBeLessThan(CLS_BUDGET);
});

test("far pages are lazy and the next pages preload", async ({ page }) => {
  const requested = new Set<number>();
  page.on("request", (request) => {
    const match = /\/12\/(\d+)\.webp/.exec(request.url());
    if (match) requested.add(Number(match[1]));
  });
  await page.goto(LONG);
  await expect(pages(page)).toHaveCount(LONG_PAGES);
  await page.waitForTimeout(500);
  expect(requested.has(30)).toBe(false);

  await scrollToPage(page, 10);
  await expect
    .poll(() => [11, 12, 13].every((n) => requested.has(n)))
    .toBe(true);
  expect(requested.has(30)).toBe(false);
});

test("a failed image can be retried", async ({ page }) => {
  let failures = 0;
  await page.route(/\/12\/5\.webp/, (route) => {
    if (failures === 0) {
      failures++;
      return route.abort();
    }
    return route.continue();
  });
  await page.goto(LONG);
  await scrollToPage(page, 5);
  const retry = page.getByRole("button", { name: messages.reader.retry });
  await expect(retry).toBeVisible();
  await retry.click();
  await expect(retry).toHaveCount(0);
  await expect
    .poll(() =>
      page
        .locator("#page-5 img")
        .evaluate((img) => (img as HTMLImageElement).naturalWidth),
    )
    .toBeGreaterThan(0);
});

/** Presses a key until the URL matches: the first press can land before hydration. */
async function pressUntilUrl(page: Page, key: string, url: RegExp) {
  await expect(async () => {
    await page.keyboard.press(key);
    await expect(page).toHaveURL(url, { timeout: 3000 });
  }).toPass({ timeout: 20_000 });
}

test("arrow keys move between chapters and the first has no previous", async ({
  page,
}) => {
  await page.goto("/titles/lantern-street/chapters/2");
  await pressUntilUrl(page, "ArrowRight", /\/chapters\/2\.5$/);
  await pressUntilUrl(page, "ArrowLeft", /\/chapters\/2$/);

  await page.goto("/titles/lantern-street/chapters/1");
  await expect(
    page.getByRole("button", { name: messages.reader.prevChapter }),
  ).toBeDisabled();
  await expect(
    page.getByRole("link", { name: messages.reader.prevChapter }),
  ).toHaveCount(0);
});

test("the chapter list opens and navigates", async ({ page }) => {
  await page.goto("/titles/lantern-street/chapters/2");
  await page.getByRole("button", { name: messages.reader.chapterList }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  // Arrow keys do not change chapter while the list is open.
  await page.keyboard.press("ArrowRight");
  await expect(page).toHaveURL(/\/chapters\/2$/);
  await dialog.getByRole("link", { name: /2\.5/ }).click();
  await expect(page).toHaveURL(/\/chapters\/2\.5$/);
});

test("the width choice is remembered", async ({ page }) => {
  await page.goto("/titles/lantern-street/chapters/1");
  await page.getByRole("button", { name: messages.reader.widthNarrow }).click();
  await expect(page.getByTestId("reader-column")).toHaveClass(/max-w-xl/);
  await page.reload();
  await expect(page.getByTestId("reader-column")).toHaveClass(/max-w-xl/);
});

test("corrupt saved settings fall back to defaults", async ({ page }) => {
  await page.addInitScript(
    ([progress, width]) => {
      localStorage.setItem(progress!, "{");
      localStorage.setItem(width!, "huge");
    },
    [PROGRESS_KEY, WIDTH_KEY],
  );
  await page.goto("/titles/lantern-street/chapters/1");
  await expect(page.getByTestId("reader-column")).toHaveClass(/max-w-3xl/);
  await expect(pages(page).first()).toBeVisible();
});

test("progress is saved and resumes at the same page", async ({ page }) => {
  await page.goto("/titles/lantern-street/chapters/3");
  await scrollToPage(page, 6);
  await page.waitForTimeout(1500);

  await page.goto("/");
  const resume = page
    .getByRole("region", { name: messages.home.recentlyViewed })
    .getByRole("link", { name: /Lantern Street/ });
  await expect(resume).toBeVisible();
  const href = await resume.getAttribute("href");
  expect(href).toMatch(/\/chapters\/3#page-\d+$/);

  await resume.click();
  const target = Number(/#page-(\d+)$/.exec(href!)![1]);
  await expect(page.locator(`#page-${target}`)).toBeInViewport();
});

/** Waits for the next save in this chapter and returns the page in it. */
async function nextSavedPage(page: Page, slug: string, since: number) {
  await expect
    .poll(async () => (await savedPlace(page, slug))?.updatedAt ?? 0)
    .toBeGreaterThan(since);
  return (await savedPlace(page, slug))?.page;
}

test("a reload stays at the page reached, not the one in the link", async ({
  page,
}) => {
  const slug = "lantern-street";
  await page.goto(`/titles/${slug}/chapters/3#page-2`);
  await scrollUntilSaved(page, slug, 5);
  // Leaving saves once more; only what the reloaded page saves counts here.
  await page.addInitScript(() => localStorage.clear());
  await page.reload();
  expect(await nextSavedPage(page, slug, 0)).toBe(5);
});

test("the browser's Back returns to the page reached", async ({ page }) => {
  const slug = "lantern-street";
  await page.goto(`/titles/${slug}/chapters/3#page-2`);
  await scrollUntilSaved(page, slug, 5);
  await page.evaluate(() => window.scrollBy(0, -2));
  await page.getByRole("link", { name: messages.reader.back }).click();
  await expect(page).toHaveURL(new RegExp(`/titles/${slug}$`));
  const { updatedAt } = (await savedPlace(page, slug))!;
  await page.goBack();
  expect(await nextSavedPage(page, slug, updatedAt)).toBe(5);
});

test("chapter numbers in odd forms never cause a server error", async ({
  page,
}) => {
  await page.goto("/titles/lantern-street/chapters/2.50");
  await expect(page.getByTestId("reader-column")).toBeVisible();
  await expect(
    page.getByRole("heading", { name: /2\.5/ }).first(),
  ).toBeVisible();

  for (const bad of ["abc", "-1", "99", "1e2", "2.555"]) {
    await page.goto(`/titles/lantern-street/chapters/${bad}`);
    await expect(page.getByText(messages.notFound.title)).toBeVisible();
  }
});

test("a draft chapter is not readable", async ({ page }) => {
  await page.goto("/titles/wind-knight/chapters/7");
  await expect(page.getByText(messages.notFound.title)).toBeVisible();
});
