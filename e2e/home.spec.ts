import { expect, test, type Page } from "@playwright/test";
import { messages } from "../src/messages/en";
import { LOGGED_OUT_STATE } from "./support/accounts";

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
  const cta = page
    .getByRole("region", { name: messages.home.featured })
    .getByRole("link", { name: messages.home.readNow })
    .first();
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
  const units = page.locator("[data-card-meta]");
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
  // The interface is English, so the browser fetches the Vietnamese letters only
  // when a title needs them. Ask for them the way such a title would.
  const result = await page.evaluate(async () => {
    const sample = "Truyện Đặc Sắc Hữu Nghị";
    const family = getComputedStyle(document.body).fontFamily.split(",")[0]!;
    const font = `16px ${family}`;
    const plain = await document.fonts.load(font, "a");
    const faces = await document.fonts.load(font, sample);
    return {
      family,
      extraFaces: faces.length - plain.length,
      loaded: document.fonts.check(font, sample),
    };
  });
  expect(result.family).toMatch(/Vietnam/i);
  // More files than plain letters need: the Vietnamese subset exists.
  expect(result.extraFaces).toBeGreaterThan(0);
  expect(result.loaded).toBe(true);
});

test("keyboard focus is visible and scrolls into view", async ({ page }) => {
  const TARGET_CARD = 6;
  let cardsFocused = 0;
  const cutOff: number[] = [];
  // Tabbing before the rows arrive would walk a page with no cards.
  await expect(
    page.locator('[aria-labelledby="row-new"] [data-card]').first(),
  ).toBeVisible();
  for (let i = 0; i < 40 && cardsFocused < TARGET_CARD; i++) {
    await page.keyboard.press("Tab");
    const state = await page.evaluate(() => {
      const el = document.activeElement;
      if (
        !el?.closest('[aria-labelledby="row-new"]') ||
        !el.hasAttribute("data-card")
      ) {
        return null;
      }
      const track = el.closest("ul")!.getBoundingClientRect();
      const card = el.getBoundingClientRect();
      return {
        outline: getComputedStyle(el).outlineStyle,
        inside: card.left >= track.left - 1 && card.right <= track.right + 1,
      };
    });
    if (!state) continue;
    cardsFocused++;
    expect(state.outline).not.toBe("none");
    if (!state.inside) cutOff.push(cardsFocused);
  }
  expect(cardsFocused).toBe(TARGET_CARD);
  expect(cutOff).toEqual([]);
});

test("the banner moves with its buttons, and hidden slides are inert", async ({
  page,
}) => {
  const banner = page.getByRole("region", { name: messages.home.featured });
  const slides = banner.locator("ul > li");
  await expect(slides).toHaveCount(5);
  await expect(slides.nth(1)).toHaveAttribute("inert");

  const second = await slides.nth(1).locator("h2").innerText();
  await banner
    .getByRole("button", { name: `${messages.home.showSlide} ${second}` })
    .click();
  await expect(slides.nth(1)).not.toHaveAttribute("inert");
  await expect(slides.nth(1).getByRole("link")).toBeInViewport();
  await expect(slides.nth(0)).toHaveAttribute("inert");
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

test.describe("recently viewed", () => {
  const PROGRESS_KEY = "os.progress.v1";
  const recentRow = (page: Page) =>
    page.getByRole("region", { name: messages.home.recentlyViewed });

  const visit = async (page: Page, slugs: Record<string, object>) => {
    await page.evaluate(
      ([key, value]) => localStorage.setItem(key!, value!),
      [PROGRESS_KEY, JSON.stringify(slugs)],
    );
    await page.reload();
  };
  const comic = {
    titleName: "Old saved name",
    type: "COMIC",
    chapterNumber: 3,
    page: 5,
    pageCount: 20,
    updatedAt: 2,
  };
  const video = {
    titleName: "Behind the Pages",
    type: "VIDEO",
    chapterNumber: 1,
    page: 1,
    updatedAt: 1,
  };

  test("comics and videos share one frame shape and current names", async ({
    page,
  }) => {
    await visit(page, { "wind-knight": comic, "behind-the-pages": video });
    const cards = recentRow(page).locator("[data-card]");
    await expect(cards).toHaveCount(2);
    // The name comes from the server, not from what the browser saved.
    await expect(cards.nth(0)).toContainText("Wind Knight");
    await expect(cards.nth(0)).toHaveAttribute(
      "href",
      "/titles/wind-knight/chapters/3#page-5",
    );
    await expect(cards.nth(0).getByRole("progressbar")).toHaveAttribute(
      "value",
      "25",
    );
    await expect(cards.nth(1)).toContainText("1:00");

    const boxes = await cards
      .locator("> div")
      .evaluateAll((els) =>
        els.map((el) => [el.clientWidth, el.clientHeight] as const),
      );
    expect(boxes[0]).toEqual(boxes[1]);
    expect(boxes[0]![0] / boxes[0]![1]).toBeCloseTo(16 / 9, 1);
  });

  test("a title that is no longer published drops out", async ({ page }) => {
    await visit(page, { "wind-knight": comic, "unpublished-draft": comic });
    await expect(recentRow(page).locator("[data-card]")).toHaveCount(1);
  });

  test("falls back to saved names when the server cannot answer", async ({
    page,
  }) => {
    await page.route("**/api/recent-titles**", (route) => route.abort());
    await visit(page, { "wind-knight": comic });
    await expect(recentRow(page).locator("[data-card]")).toContainText(
      "Old saved name",
    );
  });

  test("the endpoint refuses bad input and logged-out visitors", async ({
    page,
    playwright,
    baseURL,
  }) => {
    const bad = await page.request.get("/api/recent-titles?slug=NOT%20OK");
    expect(bad.status()).toBe(400);
    // Without this the new context takes over the READER session.
    const visitor = await playwright.request.newContext({
      baseURL,
      storageState: LOGGED_OUT_STATE,
    });
    const out = await visitor.get("/api/recent-titles?slug=wind-knight", {
      maxRedirects: 0,
    });
    expect(out.status()).toBe(307);
    await visitor.dispose();
  });
});
