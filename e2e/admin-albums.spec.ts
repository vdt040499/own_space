import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { countLabel } from "../src/lib/count-label";
import { slugify } from "../src/lib/slug";
import { messages } from "../src/messages/en";
import { FIXTURES_DIR, READER_STATE } from "./support/accounts";

const { admin } = messages;
const { photos: text } = admin;
const PROCESSING_TIMEOUT_MS = 30_000;

// Each test creates an album first, then waits for its photos.
test.describe.configure({ timeout: 90_000 });

const fixture = (name: string) => `${FIXTURES_DIR}/${name}`;

/** Creates a draft album with all details filled in, and stays on its page. */
async function createAlbum(page: Page, base: string, info: TestInfo) {
  const name = info.retry ? `${base} ${info.retry}` : base;
  await page.goto("/admin/titles/new");
  await page.getByLabel(messages.card.type.ALBUM, { exact: true }).check();
  await page.getByLabel(admin.fields.name, { exact: true }).fill(name);
  await page.getByLabel("Fantasy").check();
  await page.getByLabel(admin.fields.ageRating).selectOption("ALL");
  await page
    .getByLabel(admin.fields.rightsNote)
    .fill("Original work by the owner");
  await page.getByRole("button", { name: admin.save }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(name);
  return name;
}

const pick = (page: Page, ...files: string[]) =>
  page.getByTestId("photos-input").setInputFiles(files.map(fixture));

const tiles = (page: Page) => page.getByTestId("photo-tile");
const thumbs = (page: Page) => tiles(page).locator("img");

const tileButton = (page: Page, label: string, number: number) =>
  page.getByRole("button", {
    name: `${label}: ${messages.album.photo} ${number}`,
    exact: true,
  });

/** The files on screen, in order. Each photo has its own address. */
const order = (page: Page) =>
  thumbs(page).evaluateAll((images) =>
    images.map((image) => image.getAttribute("src")),
  );

/** Does something and waits for the server to answer, not just the screen. */
async function saved(page: Page, act: () => Promise<void>): Promise<void> {
  const answer = page.waitForResponse(
    (response) => response.request().method() === "POST",
  );
  await act();
  expect((await answer).ok()).toBe(true);
}

const publish = (page: Page) =>
  page.getByRole("button", { name: admin.publish, exact: true }).click();

test("photos become an album that readers can look through", async ({
  page,
  browser,
}, testInfo) => {
  const name = await createAlbum(page, "E2E Rooftop Walk", testInfo);

  // No photo yet, so it cannot be published.
  await publish(page);
  await expect(
    page.getByText(admin.errors.album_publish_requirements),
  ).toBeVisible();

  await pick(page, "3.png", "fake.jpg", "1.png", "2.png");
  await expect(thumbs(page)).toHaveCount(3, { timeout: PROCESSING_TIMEOUT_MS });
  await expect(tiles(page)).toHaveCount(4);
  await expect(tiles(page).last()).toContainText(
    admin.processingErrors.invalid_type,
  );
  page.on("dialog", (dialog) => dialog.accept());
  await saved(page, () => tileButton(page, text.delete, 4).click());
  await expect(tiles(page)).toHaveCount(3);

  // By button, then by dragging as on a desktop.
  const [one, two, three] = await order(page);
  await saved(page, () => tileButton(page, text.moveLater, 1).click());
  await expect.poll(() => order(page)).toEqual([two, one, three]);
  await saved(page, () => tiles(page).nth(2).dragTo(tiles(page).nth(0)));
  await expect.poll(() => order(page)).toEqual([three, two, one]);

  await saved(page, () => tileButton(page, text.useAsCover, 2).click());
  await page.reload();
  await expect(thumbs(page)).toHaveCount(3);
  expect(await order(page)).toEqual([three, two, one]);
  await expect(tileButton(page, text.useAsCover, 2)).toHaveAttribute(
    "aria-pressed",
    "true",
  );

  await publish(page);
  await expect(
    page.getByRole("button", { name: admin.unpublish }),
  ).toBeVisible();

  const reader = await browser.newContext({ storageState: READER_STATE });
  const readerPage = await reader.newPage();
  await readerPage.goto("/albums");
  const card = readerPage.locator("[data-card]", { hasText: name });
  await expect(card).toContainText(countLabel(3, messages.title.photoCount));
  await expect(card.locator("img").first()).toHaveAttribute("src", two!);
  await readerPage.goto(`/titles/${slugify(name)}`);
  const images = readerPage
    .getByRole("list", { name: messages.album.photos })
    .locator("img");
  // The fixtures differ in width, so the widths tell the photos apart.
  await expect(images).toHaveCount(3);
  for (const [index, width] of ["1700", "1400", "1100"].entries()) {
    await expect(images.nth(index)).toHaveAttribute("width", width);
  }
  await expect
    .poll(() =>
      images.first().evaluate((img: HTMLImageElement) => img.naturalWidth),
    )
    .toBeGreaterThan(0);
  await reader.close();
});

test("a photo that did not upload can be sent again", async ({
  page,
}, testInfo) => {
  await createAlbum(page, "E2E Lost Signal", testInfo);
  let uploads = 0;
  await page.route("**/dev-storage/upload**", (route) =>
    ++uploads === 2 ? route.abort() : route.continue(),
  );
  await pick(page, "1.png", "2.png", "3.png");

  await expect(page.getByText(text.uploadFailed)).toBeVisible();
  await expect(tiles(page)).toHaveCount(2);
  await page.getByRole("button", { name: text.retryUploads }).click();
  await expect(thumbs(page)).toHaveCount(3, { timeout: PROCESSING_TIMEOUT_MS });
  await expect(page.getByText(text.uploadFailed)).toHaveCount(0);
});

test("a published album keeps its last photo", async ({ page }, testInfo) => {
  await createAlbum(page, "E2E Single Frame", testInfo);
  await pick(page, "cover.png");
  await expect(thumbs(page)).toHaveCount(1, { timeout: PROCESSING_TIMEOUT_MS });
  await publish(page);
  await expect(
    page.getByRole("button", { name: admin.unpublish }),
  ).toBeVisible();

  page.on("dialog", (dialog) => dialog.accept());
  await tileButton(page, text.delete, 1).click();
  await expect(page.getByText(admin.errors.last_photo)).toBeVisible();
  await expect(thumbs(page)).toHaveCount(1);
});
