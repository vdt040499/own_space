import { expect, test, type Page } from "@playwright/test";
import { messages } from "../src/messages/en";
import { LOGGED_OUT_STATE, READER_STATE } from "./support/accounts";

const PHONE_MAX_WIDTH = 767;
const COMIC = "/titles/lantern-street";
const PAGES = [
  "/",
  "/browse",
  "/videos",
  "/albums",
  "/search?q=lantern",
  COMIC,
  "/titles/behind-the-pages",
  "/titles/harbor-at-first-light",
] as const;

/** The page itself, not its skeleton, which has no level 1 heading. */
async function open(page: Page, path: string) {
  await page.goto(path);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
}

const runningAnimations = (page: Page) =>
  page.evaluate(() =>
    document
      .getAnimations()
      .filter((animation) => animation.playState === "running")
      .map((animation) => (animation as CSSAnimation).animationName),
  );

test("no page scrolls sideways", async ({ page }) => {
  for (const path of PAGES) {
    await open(page, path);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow, path).toBeLessThanOrEqual(0);
  }
});

test("nothing moves by itself with reduced motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const path of PAGES) {
    await open(page, path);
    expect(await runningAnimations(page), path).toEqual([]);
  }
});

test("the bottom bar marks the page that is open", async ({
  page,
  viewport,
}) => {
  test.skip(viewport!.width > PHONE_MAX_WIDTH);
  await open(page, "/");
  const bar = page.getByRole("navigation", { name: messages.a11y.mainNav });
  for (const label of [
    messages.nav.albums,
    messages.nav.browse,
    messages.nav.home,
  ]) {
    const tab = bar.getByRole("link", { name: label, exact: true });
    await tab.click();
    await expect(tab).toHaveAttribute("aria-current", "page");
    // The pill has arrived when both have the same middle.
    await expect(async () => {
      const middle = (box: { x: number; width: number } | null) =>
        box!.x + box!.width / 2;
      const pill = await page.getByTestId("nav-pill").boundingBox();
      const icon = await tab.locator("svg").boundingBox();
      expect(Math.abs(middle(pill) - middle(icon))).toBeLessThan(2);
    }).toPass({ timeout: 5000 });
  }
  await open(page, COMIC);
  await expect(page.getByTestId("nav-pill")).toHaveCSS("opacity", "0");
});

test("the banner picture moves when motion is allowed", async ({ page }) => {
  await open(page, "/");
  expect(await runningAnimations(page)).toContain("hero-drift");
});

test("cards start in the upper half of a phone screen", async ({
  page,
  viewport,
}) => {
  test.skip(viewport!.width > PHONE_MAX_WIDTH);
  for (const path of ["/browse", "/videos", "/albums"]) {
    await open(page, path);
    const box = await page.locator("[data-card]").first().boundingBox();
    expect(box!.y, path).toBeLessThan(viewport!.height / 2);
  }
});

test("nothing jumps when a page replaces its skeleton", async ({
  browser,
  page,
  viewport,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  // Without JavaScript the skeleton is never replaced.
  const context = await browser.newContext({
    javaScriptEnabled: false,
    storageState: READER_STATE,
    viewport,
  });
  const waiting = await context.newPage();
  for (const [path, box, card] of [
    ["/", ".aspect-\\[2\\/3\\]", '[aria-labelledby="row-new"] [data-card]'],
    ["/browse", ".aspect-video", "[data-card]"],
    ["/videos", ".aspect-video", "[data-card]"],
    ["/albums", ".aspect-video", "[data-card]"],
    ["/search?q=lantern", ".aspect-video", "[data-card]"],
  ] as const) {
    await waiting.goto(path);
    await open(page, path);
    const top = async (place: Page, selector: string) =>
      (await place.locator(selector).first().boundingBox())!.y;
    const jump =
      (await top(page, card)) - (await top(waiting, `[role="status"] ${box}`));
    expect.soft(Math.abs(jump), path).toBeLessThanOrEqual(1);
  }
  await context.close();
});

test("loading boxes can be seen", async ({ browser }) => {
  // Without JavaScript the skeleton is never replaced.
  const context = await browser.newContext({
    javaScriptEnabled: false,
    storageState: READER_STATE,
  });
  const page = await context.newPage();
  await page.goto(COMIC);
  const box = page.locator('[role="status"] [data-slot="skeleton"]').first();
  await expect(box).toBeVisible();
  // A class of the same name in a library once cut the colour to the text.
  await expect(box).toHaveCSS("background-clip", "border-box");
  await context.close();
});

test("the active filter is scrolled into view", async ({ page }) => {
  await open(page, "/browse?genre=tutorial");
  const chip = page.getByRole("link", { name: "Tutorial", exact: true });
  await expect(chip).toHaveAttribute("aria-current", "true");
  await expect(chip).toBeInViewport({ ratio: 1 });
});

test("the chapter where reading stopped is marked", async ({ page }) => {
  await page.addInitScript(() =>
    localStorage.setItem(
      "os.progress.v1",
      JSON.stringify({
        "lantern-street": {
          titleName: "Lantern Street",
          type: "COMIC",
          chapterNumber: 2.5,
          page: 4,
          pageCount: 8,
          updatedAt: Date.now(),
        },
      }),
    ),
  );
  await open(page, COMIC);
  const tiles = page
    .getByRole("list", { name: messages.titleDetail.chapters })
    .getByRole("listitem");
  const tick = page.getByRole("img", {
    name: messages.titleDetail.chapterPassed,
  });
  const current = tiles.nth(2);
  await expect(current).toContainText(`${messages.card.page} 4`);
  await expect(current.getByRole("progressbar")).toHaveAttribute("value", "50");
  await expect(current.getByRole("link")).toHaveAttribute(
    "href",
    `${COMIC}/chapters/2.5#page-4`,
  );
  // Chapters 1 and 2 come before it; 2.5 itself and later ones have no tick.
  await expect(tiles.filter({ has: tick })).toHaveCount(2);
  await expect(tiles.nth(3).getByRole("link")).toHaveAttribute(
    "href",
    `${COMIC}/chapters/3`,
  );
});

test("the end of a chapter names the next one", async ({ page }) => {
  await page.goto(`${COMIC}/chapters/2`);
  await expect(
    page.getByRole("main").getByRole("link", { name: /2\.5/ }),
  ).toHaveAttribute("href", `${COMIC}/chapters/2.5`);
});

test.describe("logged out", () => {
  test.use({ storageState: LOGGED_OUT_STATE });

  test("the wall behind the login form is still with reduced motion", async ({
    page,
  }) => {
    await page.goto("/login");
    await expect(page.getByLabel(messages.auth.email)).toBeVisible();
    expect(await runningAnimations(page)).toContain("wall-drift");
    await page.emulateMedia({ reducedMotion: "reduce" });
    expect(await runningAnimations(page)).toEqual([]);
  });
});
