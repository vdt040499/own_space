import { expect, test } from "@playwright/test";
import { messages } from "../src/messages/en";
import { LOGGED_OUT_STATE } from "./support/accounts";

const TITLE = "/titles/behind-the-pages";
const PLAYER = 'iframe[src*="/dev-video/player/seed-behind-the-pages"]';

test("a reader watches a video, and it joins the continue row", async ({
  page,
}) => {
  await page.goto(TITLE);
  await expect(page.locator(PLAYER)).toBeVisible();
  // The player's own page must load inside the frame: a CSP or frame rule
  // that blocks it leaves an empty iframe that is still "visible".
  await expect(
    page.frameLocator(PLAYER).getByText("seed-behind-the-pages"),
  ).toBeVisible();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);

  await page.goto("/");
  await expect(
    page
      .getByRole("region", { name: messages.home.recentlyViewed })
      .getByRole("link", { name: /Behind the Pages/ }),
  ).toHaveAttribute("href", TITLE);
});

test("an unpublished video is not found and gives no player URL", async ({
  page,
}) => {
  await page.goto("/titles/unpublished-video");
  await expect(page.getByText(messages.notFound.title)).toBeVisible();
  expect(await page.content()).not.toContain("e2e-unpublished");
});

test.describe("logged out", () => {
  test.use({ storageState: LOGGED_OUT_STATE });

  test("a video asks for login and leaks no player URL", async ({ page }) => {
    const response = await page.request.get(TITLE, { maxRedirects: 0 });
    expect(response.status()).toBe(307);
    expect(await response.text()).not.toContain("seed-behind-the-pages");
    await page.goto(TITLE);
    await expect(page).toHaveURL(/\/login/);
  });
});

test("videos filter by category and tag", async ({ page }) => {
  await page.goto("/videos");
  const card = (name: string) =>
    page.getByRole("link", { name: new RegExp(name) }).filter({
      visible: true,
    });
  await page
    .getByRole("navigation", { name: messages.watch.category })
    .getByRole("link", { name: "Tutorial" })
    .click();
  await expect(card("Coloring Lantern Street")).toBeVisible();
  await expect(card("Behind the Pages")).toHaveCount(0);

  await page
    .getByRole("navigation", { name: messages.watch.tags })
    .getByRole("link", { name: "#Behind the Scenes" })
    .click();
  await expect(card("Sketching Characters")).toHaveCount(0);
  await expect(card("Coloring Lantern Street")).toBeVisible();
  await expect(page).toHaveURL(/category=tutorial&tag=behind-the-scenes/);
});

test("a similar video opens with only one player alive", async ({ page }) => {
  await page.goto(TITLE);
  await page
    .getByRole("region", { name: messages.watch.similar })
    .getByRole("link", { name: /Animating Midnight Bakery Cat/ })
    .click();
  await expect(
    page.locator('iframe[src*="seed-animating-midnight-bakery-cat"]'),
  ).toBeVisible();
  // Next keeps the old page hidden in the DOM; its player must not stay alive.
  await expect(page.locator("iframe")).toHaveCount(1);
});

test("the cover stands behind the player until it shows something", async ({
  page,
}) => {
  // A player that never answers.
  await page.route("**/dev-video/player/**", () => {});
  await page.goto(TITLE, { waitUntil: "commit" });
  const player = page.locator("article iframe");
  await expect(player).toBeVisible();
  const cover = page.locator("article .aspect-video").first();
  await expect(cover.locator("img, svg").first()).toBeVisible();
  expect(await player.boundingBox()).toEqual(await cover.boundingBox());
});
