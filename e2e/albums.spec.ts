import { expect, test, type Page } from "@playwright/test";
import { countLabel } from "../src/lib/count-label";
import { PROGRESS_STORAGE_KEY } from "../src/lib/reading-progress";
import { messages } from "../src/messages/en";
import { LOGGED_OUT_STATE } from "./support/accounts";

const NAME = "Harbor at First Light";
const ALBUM = "/titles/harbor-at-first-light";
const PHOTO_COUNT = 24;
/** Browsers place boxes on fractions of a pixel. */
const ROUNDING_PX = 1;

const { viewer } = messages.album;

const photos = (page: Page) =>
  page.getByRole("list", { name: messages.album.photos }).getByRole("link");

const viewerOf = (page: Page) => page.getByRole("dialog", { name: NAME });

/** The one photo a screen reader finds in the viewer; the others are inert. */
const shownPhoto = (page: Page, number: number) =>
  viewerOf(page).getByRole("group", {
    name: viewer.position
      .replace("{index}", String(number))
      .replace("{total}", String(PHOTO_COUNT)),
    exact: true,
  });

const card = (page: Page, name: string) =>
  page.locator("[data-card]", { hasText: name }).filter({ visible: true });

const pathAndHash = (page: Page) => {
  const { pathname, hash } = new URL(page.url());
  return `${pathname}${hash}`;
};

/**
 * Waits until the album page runs its own code. The photos are already in the
 * server's HTML, so seeing them is not enough; the saved visit is the sign.
 */
const albumRuns = (page: Page) =>
  page.waitForFunction(
    ([key, slug]) => localStorage.getItem(key!)?.includes(slug!),
    [PROGRESS_STORAGE_KEY, ALBUM.split("/").at(-1)!],
  );

test("the albums page lists albums and filters by genre", async ({ page }) => {
  await page.goto("/albums");
  await expect(card(page, NAME)).toContainText(
    countLabel(PHOTO_COUNT, messages.title.photoCount),
  );
  await page
    .getByRole("navigation", { name: messages.album.genres })
    .getByRole("link", { name: "Mystery" })
    .click();
  await expect(card(page, "Two Evenings in the Rain")).toBeVisible();
  await expect(card(page, NAME)).toHaveCount(0);
  await expect(page).toHaveURL(/\/albums\?genre=mystery$/);
});

test("home, browse and search show albums", async ({ page }) => {
  await page.goto("/");
  await expect(
    page
      .getByRole("region", { name: messages.home.newAlbums })
      .locator("[data-card]"),
  ).toHaveCount(3);

  await page.goto("/browse?type=ALBUM");
  await expect(card(page, NAME)).toBeVisible();
  await expect(card(page, "Lantern Street")).toHaveCount(0);

  await page.goto("/search?q=harbor");
  await expect(card(page, NAME)).toBeVisible();
});

test("photos stand in straight rows across the page", async ({ page }) => {
  // Photos rise as they scroll in; measure where they end up.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(ALBUM);
  await expect(photos(page)).toHaveCount(PHOTO_COUNT);

  const { list, boxes, overflow } = await photos(page).evaluateAll((links) => {
    const edges = (el: Element) => {
      const { left, right, top, height, width } = el.getBoundingClientRect();
      return { left, right, top, height, width };
    };
    return {
      list: edges(links[0]!.closest("ul")!),
      boxes: links.map(edges),
      overflow: document.documentElement.scrollWidth - window.innerWidth,
    };
  });
  expect(overflow).toBeLessThanOrEqual(0);

  const rows = new Map<number, typeof boxes>();
  for (const box of boxes) {
    const top = Math.round(box.top);
    rows.set(top, [...(rows.get(top) ?? []), box]);
  }
  const all = [...rows.values()];
  expect(all.length).toBeGreaterThan(2);
  // The last row keeps its natural size, so only the others reach the edge.
  for (const row of all.slice(0, -1)) {
    const heights = row.map(({ height }) => height);
    expect(Math.max(...heights) - Math.min(...heights)).toBeLessThanOrEqual(
      ROUNDING_PX,
    );
    expect(Math.abs(row[0]!.left - list.left)).toBeLessThanOrEqual(ROUNDING_PX);
    expect(Math.abs(row.at(-1)!.right - list.right)).toBeLessThanOrEqual(
      ROUNDING_PX,
    );
  }
});

test("Back closes the open photo and stays in the album", async ({ page }) => {
  await page.goto("/albums");
  await card(page, NAME).click();
  await albumRuns(page);
  await photos(page).nth(4).click();

  await expect(shownPhoto(page, 5)).toBeVisible();
  await expect(viewerOf(page).getByText(`5 / ${PHOTO_COUNT}`)).toBeVisible();
  const image = shownPhoto(page, 5).getByRole("img");
  await expect(image).toHaveAttribute("src", /\/photos\/5\/large\.webp$/);
  await expect
    .poll(() => image.evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBeGreaterThan(0);

  await viewerOf(page).getByRole("button", { name: viewer.next }).click();
  await expect(shownPhoto(page, 6)).toBeVisible();
  await page.keyboard.press("ArrowRight");
  await expect(shownPhoto(page, 7)).toBeVisible();
  await expect.poll(() => pathAndHash(page)).toBe(`${ALBUM}#photo-7`);

  // One step back, however many photos were looked at.
  await page.goBack();
  await expect(viewerOf(page)).toHaveCount(0);
  expect(pathAndHash(page)).toBe(ALBUM);
  await expect(photos(page).first()).toBeVisible();

  await page.goBack();
  await expect(page).toHaveURL(/\/albums$/);
});

test("the close button leaves no extra step behind", async ({ page }) => {
  await page.goto("/albums");
  await card(page, NAME).click();
  await albumRuns(page);
  await photos(page).first().click();
  await expect(shownPhoto(page, 1)).toBeVisible();
  await viewerOf(page).getByRole("button", { name: viewer.close }).click();
  await expect(viewerOf(page)).toHaveCount(0);
  await expect.poll(() => pathAndHash(page)).toBe(ALBUM);
  await page.goBack();
  await expect(page).toHaveURL(/\/albums$/);
});

test("a link to one photo opens it, and closing shows the album", async ({
  page,
}) => {
  await page.goto(`${ALBUM}#photo-5`);
  await expect(shownPhoto(page, 5)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(viewerOf(page)).toHaveCount(0);
  await expect.poll(() => pathAndHash(page)).toBe(ALBUM);
  await expect(photos(page)).toHaveCount(PHOTO_COUNT);
});

test("a photo number the album does not have opens nothing", async ({
  page,
}) => {
  await page.goto(`${ALBUM}#photo-${PHOTO_COUNT + 1}`);
  await expect(photos(page)).toHaveCount(PHOTO_COUNT);
  // The page answers clicks by now, so the viewer had its chance to open.
  await photos(page).first().click();
  await expect(shownPhoto(page, 1)).toBeVisible();
  await page.goBack();
  await expect(viewerOf(page)).toHaveCount(0);
});

test.describe("on a touch screen", () => {
  test.use({ hasTouch: true });

  test("a swipe shows the next photo", async ({ page, viewport }) => {
    await page.goto(`${ALBUM}#photo-5`);
    await expect(shownPhoto(page, 5)).toBeVisible();

    const y = viewport!.height / 2;
    const from = viewport!.width * 0.8;
    const to = viewport!.width * 0.2;
    const steps = 8;
    const touch = await page.context().newCDPSession(page);
    const send = (type: "touchStart" | "touchMove" | "touchEnd", x?: number) =>
      touch.send("Input.dispatchTouchEvent", {
        type,
        touchPoints: x === undefined ? [] : [{ x, y }],
      });
    // The viewer slides in first and takes no swipe until it is done.
    await expect(async () => {
      await send("touchStart", from);
      for (let step = 1; step <= steps; step++) {
        await send("touchMove", from + ((to - from) * step) / steps);
      }
      await send("touchEnd");
      await expect(shownPhoto(page, 6)).toBeVisible({ timeout: 1000 });
    }).toPass();
  });
});

test("an album joins the recently viewed row", async ({ page }) => {
  await page.goto(ALBUM);
  await albumRuns(page);
  await page.goto("/");
  const recent = page
    .getByRole("region", { name: messages.home.recentlyViewed })
    .getByRole("link", { name: new RegExp(NAME) });
  await expect(recent).toHaveAttribute("href", ALBUM);
  await expect(recent).toContainText(messages.card.type.ALBUM);
});

test.describe("logged out", () => {
  test.use({ storageState: LOGGED_OUT_STATE });

  test("an album asks for login and leaks no photo", async ({ page }) => {
    for (const path of [ALBUM, "/albums"]) {
      const response = await page.request.get(path, { maxRedirects: 0 });
      expect(response.status()).toBe(307);
      expect(await response.text()).not.toContain("/photos/");
    }
    await page.goto(ALBUM);
    await expect(page).toHaveURL(/\/login/);
  });
});
