import { expect, test } from "@playwright/test";
import { messages } from "../src/messages/vi";
import { LOGGED_OUT_STATE } from "./support/accounts";

const TITLE = "/titles/behind-the-pages";
const PLAYER = 'iframe[src*="/dev-video/player/seed-behind-the-pages"]';

test("a reader watches a video, and it joins the continue row", async ({
  page,
}) => {
  await page.goto(TITLE);
  await expect(page.locator(PLAYER)).toBeVisible();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);

  await page.goto("/");
  await expect(
    page
      .getByRole("region", { name: messages.home.continueReading })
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
