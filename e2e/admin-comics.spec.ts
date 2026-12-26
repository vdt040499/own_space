import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { messages } from "../src/messages/en";
import {
  ADMIN_STATE,
  FIXTURES_DIR,
  FIXTURE_PAGE_COUNT,
  READER_STATE,
} from "./support/accounts";

const PROCESSING_TIMEOUT_MS = 60_000;
const { admin } = messages;

const fixture = (name: string) => `${FIXTURES_DIR}/${name}`;
const pageNames = Array.from(
  { length: FIXTURE_PAGE_COUNT },
  (_, i) => `${i + 1}.png`,
);

/** A retried test must not collide with the title its first try made. */
const titleName = (base: string, info: TestInfo) =>
  info.retry ? `${base} ${info.retry}` : base;

async function createPublishedComic(page: Page, name: string) {
  await page.goto("/admin/titles/new");
  await page.getByLabel(admin.fields.name, { exact: true }).fill(name);
  await page.getByLabel("Fantasy").check();
  await page.getByLabel(admin.fields.ageRating).selectOption("ALL");
  await page
    .getByLabel(admin.fields.rightsNote)
    .fill("Original work by the owner");
  await page.getByRole("button", { name: admin.save }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(name);
  await page.getByRole("button", { name: admin.publish, exact: true }).click();
  await expect(
    page.getByRole("button", { name: admin.unpublish }),
  ).toBeVisible();
}

/** From the title page to the new chapter's own page. */
async function addChapter(page: Page) {
  await page.getByRole("link", { name: admin.chapters.add }).click();
  await page.getByRole("button", { name: admin.chapters.create }).click();
  await expect(page).toHaveURL(/\/admin\/chapters\/[^/]+$/);
}

const uploadedItems = (page: Page) =>
  page.getByTestId("upload-item").filter({ hasText: admin.uploader.uploaded });

/** Next keeps the page you came from in the DOM, hidden, so match what shows. */
const statusBadge = (page: Page, text: string) =>
  page.getByText(text, { exact: true }).filter({ visible: true });

const processButton = (page: Page) =>
  page.getByRole("button", { name: admin.uploader.process });

test("publishes a 30-page chapter that readers can read", async ({
  page,
  browser,
}, testInfo) => {
  test.slow();
  const name = titleName("E2E Harbor Lights", testInfo);
  await createPublishedComic(page, name);
  const titlePage = page.url();

  await page.getByTestId("cover-input").setInputFiles(fixture("cover.png"));
  await page.getByRole("button", { name: admin.cover.save }).click();
  await expect(page.getByText(admin.cover.done)).toBeVisible();

  await page.goto(titlePage);
  await addChapter(page);

  const shuffled = [...pageNames].sort(
    (a, b) => ((parseInt(a) * 7) % 31) - ((parseInt(b) * 7) % 31),
  );
  await page.getByTestId("pages-input").setInputFiles(shuffled.map(fixture));
  const names = page.getByTestId("upload-name");
  await expect(names).toHaveText(pageNames);

  // Move the last file to the top with the "up" button, then back down.
  const up = page.getByRole("button", {
    name: `${admin.uploader.moveUp}: 30.png`,
  });
  for (let i = 1; i < FIXTURE_PAGE_COUNT; i++) await up.click();
  await expect(names.first()).toHaveText("30.png");
  const down = page.getByRole("button", {
    name: `${admin.uploader.moveDown}: 30.png`,
  });
  for (let i = 1; i < FIXTURE_PAGE_COUNT; i++) await down.click();
  await expect(names).toHaveText(pageNames);

  await expect(uploadedItems(page)).toHaveCount(FIXTURE_PAGE_COUNT);
  const started = Date.now();
  await processButton(page).click();
  await expect(statusBadge(page, admin.status.READY)).toBeVisible({
    timeout: PROCESSING_TIMEOUT_MS,
  });
  const seconds = ((Date.now() - started) / 1000).toFixed(1);
  console.log(`Processing ${FIXTURE_PAGE_COUNT} pages took ${seconds} s`);

  await page.getByRole("link", { name: admin.chapters.preview }).click();
  await expect(page.getByTestId("reader-page")).toHaveCount(FIXTURE_PAGE_COUNT);
  await page.getByRole("link", { name: admin.chapters.backToChapter }).click();
  await page.getByRole("button", { name: admin.publish, exact: true }).click();
  await expect(statusBadge(page, admin.status.PUBLISHED)).toBeVisible();

  const reader = await browser.newContext({ storageState: READER_STATE });
  const readerPage = await reader.newPage();
  const slug = name.toLowerCase().replaceAll(" ", "-");
  await readerPage.goto(`/titles/${slug}/chapters/1`);
  await expect(readerPage.getByTestId("reader-page")).toHaveCount(
    FIXTURE_PAGE_COUNT,
  );
  const firstImage = readerPage
    .getByTestId("reader-page")
    .first()
    .locator("img");
  await expect(firstImage).toHaveAttribute(
    "src",
    /\/dev-storage\/public\/comics\//,
  );
  await expect
    .poll(() =>
      firstImage.evaluate((img: HTMLImageElement) => img.naturalWidth),
    )
    .toBeGreaterThan(0);
  await reader.close();
});

test("deletes a published comic for readers, with its files", async ({
  page,
  browser,
}, testInfo) => {
  const name = titleName("E2E Deleted Comic", testInfo);
  await createPublishedComic(page, name);
  const titlePage = page.url();
  await addChapter(page);
  await page
    .getByTestId("pages-input")
    .setInputFiles(["1.png", "2.png"].map(fixture));
  await expect(uploadedItems(page)).toHaveCount(2);
  await processButton(page).click();
  await expect(statusBadge(page, admin.status.READY)).toBeVisible({
    timeout: PROCESSING_TIMEOUT_MS,
  });
  await page.getByRole("button", { name: admin.publish, exact: true }).click();
  await expect(statusBadge(page, admin.status.PUBLISHED)).toBeVisible();

  const reader = await browser.newContext({ storageState: READER_STATE });
  const readerPage = await reader.newPage();
  const slug = name.toLowerCase().replaceAll(" ", "-");
  await readerPage.goto(`/titles/${slug}/chapters/1`);
  const image = readerPage.getByTestId("reader-page").first().locator("img");
  await expect(image).toHaveAttribute("src", /\/dev-storage\/public\/comics\//);
  const address = (await image.getAttribute("src"))!;
  const imageStatus = async () => (await reader.request.get(address)).status();
  expect(await imageStatus()).toBe(200);

  await page.goto(titlePage);
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: admin.delete, exact: true }).click();
  await expect(page).toHaveURL(/\/admin$/);

  for (const path of [`/titles/${slug}`, `/titles/${slug}/chapters/1`]) {
    await readerPage.goto(path);
    await expect(readerPage.getByText(messages.notFound.title)).toBeVisible();
  }
  // The files go after the answer.
  await expect.poll(imageStatus).toBe(404);
  await reader.close();
});

test("rejects a fake image and keeps the chapter from readers", async ({
  page,
  browser,
}, testInfo) => {
  const name = titleName("E2E Fake Page", testInfo);
  await createPublishedComic(page, name);
  await addChapter(page);

  // "fake.jpg" sorts after the numbered files, so it is file 3.
  await page
    .getByTestId("pages-input")
    .setInputFiles(["1.png", "2.png", "fake.jpg"].map(fixture));
  await expect(uploadedItems(page)).toHaveCount(3);
  await processButton(page).click();

  await expect(
    page.getByText(
      `${admin.fileNumber} 3: ${admin.processingErrors.invalid_type}`,
    ),
  ).toBeVisible({ timeout: PROCESSING_TIMEOUT_MS });
  await expect(
    page.getByRole("button", { name: admin.chapters.retry }),
  ).toBeVisible();

  const reader = await browser.newContext({ storageState: READER_STATE });
  const readerPage = await reader.newPage();
  const slug = name.toLowerCase().replaceAll(" ", "-");
  await readerPage.goto(`/titles/${slug}/chapters/1`);
  await expect(readerPage.getByText(messages.notFound.title)).toBeVisible();
  await expect(readerPage.getByTestId("reader-page")).toHaveCount(0);
  await reader.close();
});

test("a READER cannot call an admin action directly", async ({
  page,
  browser,
  baseURL,
}, testInfo) => {
  // The hidden fields a browser without JavaScript would send with the form.
  // React removes them on hydration, so read the server's HTML as it came.
  const noScript = await browser.newContext({
    storageState: ADMIN_STATE,
    javaScriptEnabled: false,
  });
  const source = await noScript.newPage();
  await source.goto("/admin/genres");
  // The create form is the one with a name box and no genre id.
  const hidden = await source
    .locator(
      'form:has(input[name="name"]):not(:has(input[name="id"])) input[type="hidden"]',
    )
    .evaluateAll((inputs) =>
      inputs.map((input) => {
        const { name, value } = input as HTMLInputElement;
        return [name, value] as const;
      }),
    );
  await noScript.close();
  expect(hidden.length).toBeGreaterThan(0);

  const send = (context: Page["request"], path: string, genre: string) =>
    context.post(path, {
      headers: { origin: baseURL! },
      multipart: { ...Object.fromEntries(hidden), name: genre },
    });
  const genreNames = async () => {
    await page.goto("/admin/genres");
    const boxes = page.getByRole("textbox", { name: admin.genresPage.name });
    const read = () =>
      boxes.evaluateAll((els) =>
        els.map((el) => (el as HTMLInputElement).value),
      );
    // Wait for the list itself: an empty read would pass "not.toContain".
    await expect.poll(read).toContain("Fantasy");
    return read();
  };

  const reader = await browser.newContext({ storageState: READER_STATE });
  const blocked = titleName("Reader Genre", testInfo);
  const direct = await send(reader.request, "/admin/genres", blocked);
  expect(direct.status()).toBe(403);
  // Around the proxy. Next does not load admin actions for other pages, so
  // this only shows nothing is created; adminAction's own check is unit-tested.
  await send(reader.request, "/", blocked);
  expect(await genreNames()).not.toContain(blocked);

  // Control: the same request from the ADMIN works, so it was well formed.
  const allowed = titleName("Admin Genre", testInfo);
  await send(page.request, "/admin/genres", allowed);
  expect(await genreNames()).toContain(allowed);
  await reader.close();
});

test("retries a file whose upload failed", async ({ page }, testInfo) => {
  await createPublishedComic(page, titleName("E2E Retry", testInfo));
  await addChapter(page);

  let uploads = 0;
  await page.route("**/dev-storage/upload**", (route) =>
    ++uploads === 2 ? route.abort() : route.continue(),
  );
  await page
    .getByTestId("pages-input")
    .setInputFiles(["1.png", "2.png", "3.png"].map(fixture));

  const second = page.getByTestId("upload-item").nth(1);
  await expect(second).toContainText(admin.uploader.failed);
  await expect(uploadedItems(page)).toHaveCount(2);
  await expect(processButton(page)).toBeDisabled();

  await second.getByRole("button", { name: admin.uploader.retry }).click();
  await expect(second).toContainText(admin.uploader.uploaded);
  await expect(processButton(page)).toBeEnabled();

  // Reorder by dragging, as on a desktop.
  const items = page.getByTestId("upload-item");
  await items.nth(2).dragTo(items.nth(0));
  await expect(page.getByTestId("upload-name")).toHaveText([
    "3.png",
    "1.png",
    "2.png",
  ]);

  // The order on screen is the order the pages are published in. The fixtures
  // differ in width, so the widths tell the pages apart.
  await processButton(page).click();
  await expect(statusBadge(page, admin.status.READY)).toBeVisible({
    timeout: PROCESSING_TIMEOUT_MS,
  });
  await page.getByRole("link", { name: admin.chapters.preview }).click();
  const images = page.getByTestId("reader-page").locator("img");
  await expect(images).toHaveCount(3);
  for (const [index, width] of ["1600", "1100", "1400"].entries()) {
    await expect(images.nth(index)).toHaveAttribute("width", width);
  }
});

test("saving a title twice keeps what was chosen", async ({
  page,
}, testInfo) => {
  await createPublishedComic(page, titleName("E2E Saved Twice", testInfo));
  // The "new title" page stays in the DOM, hidden; look at the edit form only.
  const form = page.getByRole("region", { name: admin.editTitle });
  const rating = form.getByLabel(admin.fields.ageRating);
  const save = form.getByRole("button", { name: admin.save });

  await rating.selectOption("AGE_18");
  await save.click();
  await expect(form.getByText(admin.saved)).toBeVisible();
  await expect(rating).toHaveValue("AGE_18");

  // A refused save must not throw away what was typed either.
  const note = form.getByLabel(admin.fields.rightsNote);
  await note.fill("");
  await form.getByLabel(admin.fields.description).fill("Still here");
  await save.click();
  await expect(form.getByText(admin.errors.publish_requirements)).toBeVisible();
  await expect(form.getByLabel(admin.fields.description)).toHaveValue(
    "Still here",
  );
  await expect(note).toHaveValue("");
});
