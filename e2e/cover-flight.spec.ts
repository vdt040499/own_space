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

test.beforeEach(async ({ page }) => {
  await recordFlights(page);
});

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

test("a banner button shows the name at once", async ({ page }) => {
  await page.goto("/");
  const slide = page.locator(".hero-slide").first();
  const name = await slide.getByRole("heading").innerText();
  await slide.getByRole("link").click();
  // The banner has a heading of the same name.
  await expect(page.locator("article h1")).toHaveText(name);
  const { skeletons } = await seenSoFar(page);
  expect(skeletons.at(-1)?.text).toContain(name);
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
});
