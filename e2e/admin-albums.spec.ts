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

const { review } = text;

const viewer = (page: Page, album: string) =>
  page.getByRole("dialog", { name: album, exact: true });
const picker = (page: Page) =>
  page.getByRole("dialog", { name: review.choose });
const barButton = (page: Page, name: string) =>
  page
    .getByRole("group", { name: review.actions })
    .getByRole("button", { name, exact: true });

const openPhoto = (page: Page, number: number) =>
  page
    .getByRole("link", {
      name: `${text.open}: ${messages.album.photo} ${number}`,
      exact: true,
    })
    .click();

/** Waits until the open photo is the one with this width. */
const expectOpen = (page: Page, width: number) =>
  expect(page.locator(".yarl__slide_current img")).toHaveJSProperty(
    "naturalWidth",
    width,
  );

/** Uploads files and waits until they are processed. */
async function addPhotos(page: Page, ...files: string[]) {
  await pick(page, ...files);
  await expect(thumbs(page)).toHaveCount(files.length, {
    timeout: PROCESSING_TIMEOUT_MS,
  });
}

test("a photo in the wrong album is moved while looking through it", async ({
  page,
  browser,
}, testInfo) => {
  const target = await createAlbum(page, "E2E Harbour Lights", testInfo);
  const targetUrl = page.url();
  const source = await createAlbum(page, "E2E Market Morning", testInfo);
  const sourceUrl = page.url();
  await addPhotos(page, "1.png", "2.png", "3.png");

  await openPhoto(page, 1);
  await expectOpen(page, 1100);
  await page.keyboard.press("ArrowRight");
  await expectOpen(page, 1400);
  await expect(page).toHaveURL(`${sourceUrl}#photo-2`);

  // Escape closes the list and not the viewer behind it.
  await barButton(page, review.move).click();
  await expect(picker(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(picker(page)).toBeHidden();
  await expect(viewer(page, source)).toBeVisible();

  await barButton(page, review.move).click();
  await saved(page, () =>
    picker(page).getByRole("button", { name: target }).click(),
  );
  await expectOpen(page, 1700);
  await expect(
    viewer(page, source).getByRole("link", { name: target }),
  ).toBeVisible();

  // The message makes room when another photo is shown.
  await page.keyboard.press("ArrowLeft");
  await expectOpen(page, 1100);
  await expect(
    viewer(page, source).getByRole("link", { name: target }),
  ).toHaveCount(0);
  await page.keyboard.press("ArrowRight");
  await expectOpen(page, 1700);

  await saved(page, () => barButton(page, text.useAsCover).click());
  await expect(barButton(page, text.useAsCover)).toHaveAttribute(
    "aria-pressed",
    "true",
  );

  // Back closes the photo and stays in the album.
  await page.goBack();
  await expect(viewer(page, source)).toHaveCount(0);
  await expect(page).toHaveURL(sourceUrl);
  await expect(tiles(page)).toHaveCount(2);

  await page.goto(targetUrl);
  await openPhoto(page, 1);
  await expectOpen(page, 1400);
  await page.keyboard.press("Escape");
  await expect(viewer(page, target)).toHaveCount(0);
  await publish(page);
  await expect(
    page.getByRole("button", { name: admin.unpublish }),
  ).toBeVisible();

  const reader = await browser.newContext({ storageState: READER_STATE });
  const response = await (await reader.newPage()).goto(targetUrl);
  expect(response?.status()).toBe(403);
  await reader.close();
});

test("moving to a published album asks first", async ({ page }, testInfo) => {
  const target = await createAlbum(page, "E2E Open Gallery", testInfo);
  await addPhotos(page, "cover.png");
  await publish(page);
  await expect(
    page.getByRole("button", { name: admin.unpublish }),
  ).toBeVisible();
  const source = await createAlbum(page, "E2E Lone Photo", testInfo);
  await addPhotos(page, "1.png");

  await openPhoto(page, 1);
  await barButton(page, review.move).click();
  const choice = picker(page).getByRole("button", { name: target });
  page.once("dialog", (dialog) => {
    expect(dialog.message()).toBe(review.confirmPublished);
    void dialog.dismiss();
  });
  await choice.click();
  await expect(picker(page)).toBeVisible();
  await expectOpen(page, 1100);

  page.once("dialog", (dialog) => dialog.accept());
  await saved(page, () => choice.click());
  // That was the only photo: the viewer closes and the page says what happened.
  await expect(viewer(page, source)).toHaveCount(0);
  await expect(page.getByText(text.empty)).toBeVisible();
  await expect(page.getByRole("link", { name: target })).toBeVisible();
});

test("photos can be reviewed on a phone, also when saving fails", async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 360, height: 780 });
  const album = await createAlbum(page, "E2E Pocket Review", testInfo);
  await addPhotos(page, "1.png", "2.png", "3.png");
  await openPhoto(page, 1);
  await expectOpen(page, 1100);

  // The whole photo is above the bar, and the bar fits the screen.
  const bar = page.getByRole("group", { name: review.actions });
  const [photoBox, barBox] = [
    await page.locator(".yarl__slide_current img").boundingBox(),
    await bar.boundingBox(),
  ];
  expect(photoBox!.y + photoBox!.height).toBeLessThanOrEqual(barBox!.y + 1);
  expect(barBox!.x + barBox!.width).toBeLessThanOrEqual(360);
  await barButton(page, review.move).click();
  const listBox = await picker(page).boundingBox();
  expect(listBox!.width).toBeLessThanOrEqual(360);
  await picker(page).getByRole("button", { name: review.cancel }).click();

  // The connection is lost: the photo comes back, with the reason.
  page.on("dialog", (dialog) => dialog.accept());
  await page.route("**/admin/titles/**", (route) =>
    route.request().method() === "POST" ? route.abort() : route.continue(),
  );
  await barButton(page, text.delete).click();
  await expect(viewer(page, album).getByRole("alert")).toHaveText(
    admin.errors.unexpected,
  );
  await expectOpen(page, 1100);
  await page.unroute("**/admin/titles/**");

  // A slow connection: going on to the next photo while the delete is being
  // saved must not bring the deleted photo back, not even for a moment.
  await page.route("**/admin/titles/**", async (route) => {
    if (route.request().method() === "POST") {
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
    await route.continue();
  });
  await saved(page, async () => {
    await barButton(page, text.delete).click();
    await expectOpen(page, 1400);
    await page.evaluate(() => {
      const count = () =>
        document.querySelectorAll('[data-testid="photo-tile"]').length;
      const seen = window as unknown as { mostTiles: number };
      seen.mostTiles = count();
      new MutationObserver(() => {
        seen.mostTiles = Math.max(seen.mostTiles, count());
      }).observe(document.body, { childList: true, subtree: true });
    });
    await page.keyboard.press("ArrowRight");
    await expectOpen(page, 1700);
  });
  await page.waitForLoadState("networkidle");
  await expectOpen(page, 1700);
  await expect(tiles(page)).toHaveCount(2);
  expect(
    await page.evaluate(
      () => (window as unknown as { mostTiles: number }).mostTiles,
    ),
  ).toBe(2);
});

test("the open photo stays as it is while others are processed", async ({
  page,
}, testInfo) => {
  await createAlbum(page, "E2E Steady View", testInfo);
  await addPhotos(page, "1.png", "2.png");
  await openPhoto(page, 2);
  await expectOpen(page, 1400);
  const { zoomIn, zoomOut } = messages.album.viewer;
  const zoomedOut = page.getByRole("button", { name: zoomOut });
  await page.getByRole("button", { name: zoomIn }).click();
  await expect(zoomedOut).toBeEnabled();

  await pick(page, "3.png", "4.png", "5.png", "6.png");
  await expect(thumbs(page)).toHaveCount(6, { timeout: PROCESSING_TIMEOUT_MS });
  await expectOpen(page, 1400);
  await expect(zoomedOut).toBeEnabled();
  await expect(page).toHaveURL(/#photo-2$/);
});
