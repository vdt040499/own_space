import { expect, test } from "@playwright/test";
import { messages } from "../src/messages/vi";

const MOBILE_NAV_MAX_WIDTH = 767;
const LONG_TITLE =
  "The Lantern Keepers' Long Winter Journey Across the Silent Sea";

test.beforeEach(async ({ page }) => {
  await page.goto("/");
});

test("no horizontal page scroll", async ({ page }) => {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});

test("hero shows title and read button", async ({ page }) => {
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  const cta = page.getByRole("link", { name: messages.home.readNow });
  await expect(cta).toBeVisible();
  await expect(cta).toBeInViewport();
});

test("long title stays inside its card", async ({ page }) => {
  const name = page.locator("[data-card-name]", { hasText: LONG_TITLE });
  const box = await name.evaluate((el) => {
    const lineHeight = parseFloat(getComputedStyle(el).lineHeight);
    return {
      overflowX: el.scrollWidth - el.clientWidth,
      height: el.getBoundingClientRect().height,
      twoLines: lineHeight * 2 + 1,
    };
  });
  expect(box.overflowX).toBeLessThanOrEqual(0);
  expect(box.height).toBeLessThanOrEqual(box.twoLines);
});

test("chapter number never splits from its label", async ({ page }) => {
  const units = page.locator("[data-card] > div:last-child > span:first-child");
  const tooTall = await units.evaluateAll((els) =>
    els
      .filter((el) => {
        const lineHeight = parseFloat(getComputedStyle(el).lineHeight);
        return el.getBoundingClientRect().height > lineHeight + 1;
      })
      .map((el) => el.textContent),
  );
  expect(tooTall).toEqual([]);
});

test("vietnamese text uses the loaded body font", async ({ page }) => {
  const result = await page.evaluate(async () => {
    await document.fonts.ready;
    const family = getComputedStyle(document.body).fontFamily.split(",")[0]!;
    return {
      family,
      loaded: document.fonts.check(`16px ${family}`, "Truyện Đặc Sắc Hữu Nghị"),
    };
  });
  expect(result.family).toMatch(/Vietnam/i);
  expect(result.loaded).toBe(true);
});

test("keyboard focus is visible and scrolls into view", async ({ page }) => {
  const TARGET_CARD = 6;
  let cardsFocused = 0;
  // Tabbing before the rows arrive would walk a page with no cards.
  await expect(
    page.locator('[aria-labelledby="row-new"] [data-card]').first(),
  ).toBeVisible();
  for (let i = 0; i < 40 && cardsFocused < TARGET_CARD; i++) {
    await page.keyboard.press("Tab");
    const inNewRow = await page.evaluate(
      () =>
        !!document.activeElement?.closest('[aria-labelledby="row-new"]') &&
        document.activeElement.hasAttribute("data-card"),
    );
    if (inNewRow) cardsFocused++;
  }
  expect(cardsFocused).toBe(TARGET_CARD);

  const state = await page.evaluate(() => {
    const el = document.activeElement as HTMLElement;
    const track = el.closest("ul")!.getBoundingClientRect();
    const card = el.getBoundingClientRect();
    return {
      outline: getComputedStyle(el).outlineStyle,
      inside: card.left >= track.left - 1 && card.right <= track.right + 1,
    };
  });
  expect(state.outline).not.toBe("none");
  expect(state.inside).toBe(true);
});

test("mobile nav only on small screens", async ({ page, viewport }) => {
  const nav = page.getByRole("navigation", { name: messages.a11y.mainNav });
  if (viewport!.width <= MOBILE_NAV_MAX_WIDTH) {
    await expect(nav).toBeVisible();
  } else {
    await expect(nav).toBeHidden();
  }
});

test("reduced motion turns card transitions off", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const property = await page
    .locator("[data-card] > div")
    .first()
    .evaluate((el) => getComputedStyle(el).transitionProperty);
  expect(property).toBe("none");
});

test("screenshot", async ({ page }, testInfo) => {
  // Wait for the real page, not the loading skeleton.
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({
    path: `e2e/screenshots/home-${testInfo.project.name}.png`,
    fullPage: true,
  });
});
