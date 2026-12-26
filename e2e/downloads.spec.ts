import { expect, test, type Page } from "@playwright/test";
import { messages } from "../src/messages/en";
import { ADMIN_STATE, LOGGED_OUT_STATE } from "./support/accounts";
import {
  addFriendHere,
  allowDownloads,
  logInElsewhere,
  openPeople,
} from "./support/people";

const ALBUM = "harbor-at-first-light";
const VIDEO = "behind-the-pages";
const ADDRESSES = [
  `/api/downloads/albums/${ALBUM}`,
  `/api/downloads/videos/${VIDEO}`,
  "/api/downloads/photos/any",
];

const albumLink = (page: Page) =>
  page.getByRole("link", { name: messages.album.download });
const videoLink = (page: Page) =>
  page.getByRole("link", { name: `${messages.watch.download} (720p)` });
const photoButton = (page: Page) =>
  page.getByRole("button", { name: messages.album.viewer.download });

const overflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

test("without the permission there are no buttons, and the server refuses", async ({
  page,
}) => {
  await page.goto(`/titles/${ALBUM}#photo-1`);
  await expect(
    page.getByRole("button", { name: messages.album.viewer.close }),
  ).toBeVisible();
  await expect(photoButton(page)).toHaveCount(0);
  await expect(page.locator('a[href*="/api/downloads/"]')).toHaveCount(0);

  await page.goto(`/titles/${VIDEO}`);
  await expect(page.locator("iframe")).toBeVisible();
  await expect(page.locator('a[href*="/api/downloads/"]')).toHaveCount(0);

  for (const address of ADDRESSES) {
    const response = await page.request.get(address);
    expect(response.status(), address).toBe(403);
    expect(await response.text()).toBe(messages.download.notAllowed);
  }
});

test("the owner allows a friend, whose buttons appear and fit", async ({
  browser,
  viewport,
}) => {
  const owner = await browser.newContext({
    storageState: ADMIN_STATE,
    viewport,
  });
  const people = await owner.newPage();
  await openPeople(people);
  const friend = await addFriendHere(people, "Downloads");
  const page = await logInElsewhere(browser, friend, viewport);
  await page.goto(`/titles/${ALBUM}`);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(albumLink(page)).toHaveCount(0);

  await allowDownloads(people, friend);
  expect(await overflow(people)).toBeLessThanOrEqual(0);

  await page.reload();
  await expect(albumLink(page)).toBeVisible();
  expect(await overflow(page)).toBeLessThanOrEqual(0);

  await page.goto(`/titles/${VIDEO}`);
  await expect(videoLink(page)).toBeVisible();
  expect(await overflow(page)).toBeLessThanOrEqual(0);

  await page.goto(`/titles/${ALBUM}#photo-1`);
  await expect(photoButton(page)).toBeInViewport({ ratio: 1 });
  await expect(
    page.getByRole("button", { name: messages.album.viewer.close }),
  ).toBeInViewport({ ratio: 1 });
  await page.context().close();
  await owner.close();
});

test.describe("logged out", () => {
  test.use({ storageState: LOGGED_OUT_STATE });

  test("downloads answer 401", async ({ page }) => {
    for (const address of ADDRESSES) {
      const response = await page.request.get(address, { maxRedirects: 0 });
      expect(response.status(), address).toBe(401);
    }
  });
});
