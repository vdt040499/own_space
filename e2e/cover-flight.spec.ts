import { expect, test, type Page } from "@playwright/test";
import { forgetSeen, recordFlights, seenSoFar } from "./support/flights";

const COMIC = { slug: "wind-knight", name: "Wind Knight" };
const VIDEO = { slug: "behind-the-pages", name: "Behind the Pages" };
const ALBUM = { slug: "harbor-at-first-light", name: "Harbor at First Light" };
const OTHER = { slug: "lantern-street", name: "Lantern Street" };

const card = (page: Page, slug: string, inside = "main") =>
  page.locator(`${inside} [data-card][href="/titles/${slug}"]`).first();

const heading = (page: Page, name: string) =>
  page.getByRole("heading", { level: 1, name }).filter({ visible: true });

async function open(page: Page, path: string) {
  await page.goto(path);
  await expect(page.locator("[data-card]").first()).toBeVisible();
}

/** Covers that really moved, and not only from the skeleton to the page. */
const moved = async (page: Page) =>
  (await seenSoFar(page)).flights.filter(
    ({ from, to }) => Math.abs(from.width - to.width) > 1,
  );

test.beforeEach(async ({ page }) => {
  await recordFlights(page);
});

for (const [title, from] of [
  [COMIC, "/browse"],
  [VIDEO, "/videos"],
] as const) {
  test(`the cover of "${title.name}" flies from its card to its page`, async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (message) => {
      if (message.type() === "error") errors.push(message.text());
    });
    await open(page, from);
    await card(page, title.slug).click();
    await expect(heading(page, title.name)).toBeVisible();
    await expect.poll(() => moved(page)).toHaveLength(1);
    const [flight] = await moved(page);
    const shape = ({ width, height }: { width: number; height: number }) =>
      width / height;
    expect(flight!.to.width).toBeGreaterThan(flight!.from.width);
    // Same shape, so the picture is not squeezed on the way.
    expect(shape(flight!.from)).toBeCloseTo(shape(flight!.to), 1);
    // React complains here when two pictures have the same name.
    expect(errors).toEqual([]);
  });
}

for (const [title, from] of [
  [COMIC, "/browse"],
  [VIDEO, "/videos"],
  [ALBUM, "/albums"],
] as const) {
  test(`the skeleton is already "${title.name}", and nothing jumps`, async ({
    page,
  }) => {
    await open(page, from);
    await card(page, title.slug).click();
    await expect(heading(page, title.name)).toBeVisible();
    const skeleton = (await seenSoFar(page)).skeletons.at(-1);
    expect(skeleton?.text).toContain(title.name);
    const nameTop = await heading(page, title.name).evaluate(
      (h1) =>
        h1.getBoundingClientRect().top -
        h1.closest("main")!.getBoundingClientRect().top,
    );
    expect(Math.abs(nameTop - skeleton!.nameTop!)).toBeLessThan(2);
  });
}

test("a similar video flies to the page that opens", async ({ page }) => {
  await page.goto(`/titles/${VIDEO.slug}`);
  await expect(heading(page, VIDEO.name)).toBeVisible();
  const similar = page.locator("[aria-labelledby=similar-heading] [data-card]");
  const name = await similar.first().locator("[data-card-name]").innerText();
  await similar.first().scrollIntoViewIfNeeded();
  await similar.first().click();
  await expect(heading(page, name)).toBeVisible();
  await expect.poll(() => moved(page)).toHaveLength(1);
});

test("a title in two rows flies from the card that was tapped", async ({
  page,
}) => {
  await page.goto(`/titles/${VIDEO.slug}`);
  await expect(heading(page, VIDEO.name)).toBeVisible();
  for (const row of ["row-recent", "row-videos"]) {
    await open(page, "/");
    const tapped = card(page, VIDEO.slug, `[aria-labelledby="${row}"]`);
    await tapped.scrollIntoViewIfNeeded();
    await tapped.click();
    await expect(heading(page, VIDEO.name)).toBeVisible();
    await expect.poll(() => moved(page), row).toHaveLength(1);
  }
});

test("a banner button shows the cover at once, without a flight", async ({
  page,
}) => {
  await page.goto("/");
  const slide = page.locator(".hero-slide").first();
  const name = await slide.getByRole("heading").innerText();
  await slide.getByRole("link").click();
  // The banner has a heading of the same name.
  await expect(page.locator("article h1")).toHaveText(name);
  const { skeletons } = await seenSoFar(page);
  expect(skeletons.at(-1)?.text).toContain(name);
  expect(await moved(page)).toEqual([]);
});

test("a link that is no card never shows the cover tapped before", async ({
  page,
}) => {
  await open(page, "/browse");
  await card(page, COMIC.slug).click();
  await expect(heading(page, COMIC.name)).toBeVisible();
  await forgetSeen(page);
  await page.evaluate((path) => {
    const { next } = window as unknown as {
      next: { router: { push(path: string): void } };
    };
    next.router.push(path);
  }, `/titles/${OTHER.slug}`);
  await expect(heading(page, OTHER.name)).toBeVisible();
  const { skeletons } = await seenSoFar(page);
  for (const { text } of skeletons) expect(text).not.toContain(COMIC.name);
  expect(await moved(page)).toEqual([]);
});

test("with reduced motion nothing flies, and Back finds the list as it was", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page, "/browse");
  const tapped = card(page, COMIC.slug);
  await tapped.scrollIntoViewIfNeeded();
  const before = await page.evaluate(() => scrollY);
  await tapped.click();
  await expect(heading(page, COMIC.name)).toBeVisible();
  expect((await seenSoFar(page)).flights).toEqual([]);
  await page.goBack();
  await expect(tapped).toBeInViewport();
  expect(await page.evaluate(() => scrollY)).toBe(before);
});
