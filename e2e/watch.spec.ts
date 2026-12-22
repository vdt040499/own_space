import { expect, test, type Page } from "@playwright/test";
import { messages } from "../src/messages/vi";
import { LOGGED_OUT_STATE } from "./support/accounts";

const TITLE = "/titles/behind-the-pages";
const player = (page: Page, number: number) =>
  page.locator(
    `iframe[src*="/dev-video/player/seed-behind-the-pages-${number}"]`,
  );

test("a reader opens an episode and moves between episodes", async ({
  page,
}) => {
  await page.goto(TITLE);
  await page
    .getByRole("list", { name: messages.titleDetail.episodes })
    .getByRole("link")
    .first()
    .click();
  await expect(player(page, 1)).toBeVisible();
  await expect(
    page.getByRole("link", { name: messages.watch.prev }),
  ).toHaveCount(0);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);

  await page.getByRole("link", { name: messages.watch.next }).click();
  await expect(player(page, 2)).toBeVisible();
  // Next keeps the old page hidden in the DOM; its player must not stay alive.
  await expect(page.locator("iframe")).toHaveCount(1);

  await page.getByRole("link", { name: messages.watch.prev }).click();
  await expect(player(page, 1)).toBeVisible();
  await expect(page.locator("iframe")).toHaveCount(1);
});

test("watching an episode puts the video in the continue row", async ({
  page,
}) => {
  await page.goto(`${TITLE}/episodes/3`);
  await expect(player(page, 3)).toBeVisible();

  await page.goto("/");
  const resume = page
    .getByRole("region", { name: messages.home.continueReading })
    .getByRole("link", { name: /Behind the Pages/ });
  await expect(resume).toHaveAttribute("href", `${TITLE}/episodes/3`);

  await page.goto(TITLE);
  await expect(
    page.getByRole("link", {
      name: `${messages.titleDetail.continueEpisode} 3`,
    }),
  ).toHaveAttribute("href", `${TITLE}/episodes/3`);
});

test("an unpublished episode is not found and gives no player URL", async ({
  page,
}) => {
  await page.goto(`${TITLE}/episodes/7`);
  await expect(page.getByText(messages.notFound.title)).toBeVisible();
  expect(await page.content()).not.toContain("e2e-unpublished");
});

test("odd episode numbers show the 404", async ({ page }) => {
  await page.goto(`${TITLE}/episodes/1.5`);
  await expect(page.getByText(messages.notFound.title)).toBeVisible();
});

test.describe("logged out", () => {
  test.use({ storageState: LOGGED_OUT_STATE });

  test("an episode asks for login and leaks no player URL", async ({
    page,
  }) => {
    const response = await page.request.get(`${TITLE}/episodes/1`, {
      maxRedirects: 0,
    });
    expect(response.status()).toBe(307);
    expect(await response.text()).not.toContain("seed-behind-the-pages");
    await page.goto(`${TITLE}/episodes/1`);
    await expect(page).toHaveURL(/\/login/);
  });
});
