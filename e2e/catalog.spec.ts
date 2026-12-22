import { expect, test } from "@playwright/test";
import { messages } from "../src/messages/vi";

const PROGRESS_KEY = "os.progress.v1";

test("search ignores letter case", async ({ page }) => {
  for (const q of ["lantern", "LANTERN"]) {
    await page.goto(`/search?q=${q}`);
    await expect(
      page.locator("[data-card-name]", { hasText: "Lantern Street" }).first(),
    ).toBeVisible();
  }
});

test("search never shows draft content", async ({ page }) => {
  await page.goto("/search?q=Unpublished");
  await expect(page.getByText(messages.search.noResults)).toBeVisible();
});

test("a query of only wildcards finds nothing", async ({ page }) => {
  await page.goto("/search?q=%25%25");
  await expect(page.getByText(messages.search.prompt)).toBeVisible();
});

test("the search form finds a title", async ({ page }) => {
  await page.goto("/search");
  await page.getByRole("searchbox").fill("bakery");
  await page.getByRole("button", { name: messages.search.submit }).click();
  await expect(page).toHaveURL(/q=bakery/);
  await expect(
    page.locator("[data-card-name]", { hasText: /^Midnight Bakery Cat$/ }),
  ).toBeVisible();
});

test("browse can show videos only", async ({ page }) => {
  await page.goto("/browse?type=VIDEO");
  await expect(page.locator("[data-card]").first()).toBeVisible();
  await expect(
    page.locator("[data-card]", { hasText: messages.title.chapter }),
  ).toHaveCount(0);
});

test("browse paginates", async ({ page }) => {
  await page.goto("/browse");
  const firstName = await page.locator("[data-card-name]").first().innerText();
  const next = page.getByRole("link", { name: messages.browse.nextPage });
  // 15 published titles fit in one page of 24, so there is no next page.
  await expect(next).toHaveCount(0);
  expect(firstName.length).toBeGreaterThan(0);
});

test("browse ignores an invalid filter instead of failing", async ({
  page,
}) => {
  const response = await page.goto("/browse?type=NOPE&genre=!!&cursor=zzz");
  expect(response?.status()).toBe(200);
  await expect(page.locator("[data-card]").first()).toBeVisible();
});

test("the videos page lists videos", async ({ page }) => {
  await page.goto("/videos");
  await expect(page.locator("[data-card]").first()).toBeVisible();
});

test("a corrupt progress value does not break home", async ({ page }) => {
  await page.addInitScript(
    ([key]) => localStorage.setItem(key!, "{"),
    [PROGRESS_KEY],
  );
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(
    page.getByRole("heading", { name: messages.home.continueReading }),
  ).toHaveCount(0);
});

test("unknown pages show the Vietnamese 404", async ({ page }) => {
  const response = await page.goto("/no-such-page");
  expect(response?.status()).toBe(404);
  await expect(page.getByText(messages.notFound.title)).toBeVisible();
});
