import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import sharp from "sharp";
import { slugify } from "../src/lib/slug";
import { messages } from "../src/messages/en";
import { readZip } from "../test/fixtures/read-zip";
import { createAlbum, photoThumbs, pickPhotos } from "./support/albums";
import {
  addFriendHere,
  allowDownloads,
  logInElsewhere,
  openPeople,
} from "./support/people";

const { admin } = messages;
const PROCESSING_TIMEOUT_MS = 30_000;
test.describe.configure({ timeout: 90_000 });

/** Does something that starts a download, and reads the file. */
async function downloaded(page: Page, act: () => Promise<void>) {
  const started = page.waitForEvent("download");
  await act();
  const download = await started;
  return {
    name: download.suggestedFilename(),
    data: await readFile(await download.path()),
  };
}

const widthOf = async (data: Buffer) => (await sharp(data).metadata()).width;

test("a draft for the owner, then an album, a photo and a video for a friend", async ({
  page,
  browser,
}, testInfo) => {
  const name = await createAlbum(page, "E2E Take Home", testInfo);
  const slug = slugify(name);
  const editPage = page.url();
  await pickPhotos(page, "1.png", "2.png", "3.png");
  await expect(photoThumbs(page)).toHaveCount(3, {
    timeout: PROCESSING_TIMEOUT_MS,
  });
  // An order of its own, so the archive cannot be right by accident.
  const saved = page.waitForResponse(
    (response) => response.request().method() === "POST",
  );
  await page
    .getByRole("button", {
      name: `${admin.photos.moveLater}: ${messages.album.photo} 1`,
      exact: true,
    })
    .click();
  expect((await saved).ok()).toBe(true);

  const albumLink = (on: Page) =>
    on.getByRole("link", { name: messages.album.download });
  const checkAlbum = async (on: Page) => {
    const zip = await downloaded(on, () => albumLink(on).click());
    expect(zip.name).toBe(`${slug}.zip`);
    const files = readZip(zip.data);
    expect(files.map((file) => file.name)).toEqual([
      `${slug}-001.webp`,
      `${slug}-002.webp`,
      `${slug}-003.webp`,
    ]);
    // The fixtures differ in width, so the widths tell the photos apart.
    expect(await Promise.all(files.map((file) => widthOf(file.data)))).toEqual([
      1400, 1100, 1700,
    ]);
  };

  // Not published yet: the owner can download it.
  await page.getByRole("link", { name: admin.photos.preview }).click();
  await checkAlbum(page);

  await page.goto(editPage);
  await page.getByRole("button", { name: admin.publish, exact: true }).click();
  await expect(
    page.getByRole("button", { name: admin.unpublish }),
  ).toBeVisible();

  await openPeople(page);
  const friend = await addFriendHere(page, "Take Home");
  await allowDownloads(page, friend);
  const friendPage = await logInElsewhere(browser, friend);
  await friendPage.goto(`/titles/${slug}`);
  await checkAlbum(friendPage);

  await friendPage.goto(`/titles/${slug}#photo-2`);
  const photo = await downloaded(friendPage, () =>
    friendPage
      .getByRole("button", { name: messages.album.viewer.download })
      .click(),
  );
  expect(photo.name).toBe(`${slug}-002.webp`);
  expect(await widthOf(photo.data)).toBe(1100);

  await friendPage.goto("/titles/behind-the-pages");
  const video = await downloaded(friendPage, () =>
    friendPage
      .getByRole("link", { name: `${messages.watch.download} (720p)` })
      .click(),
  );
  expect(video.name).toBe("behind-the-pages.mp4");
  expect(video.data.length).toBe(1024);

  // What a browser sends to continue after a break.
  const rest = await friendPage.request.get(
    "/api/downloads/videos/behind-the-pages",
    { headers: { range: "bytes=1000-" } },
  );
  expect(rest.status()).toBe(206);
  expect(rest.headers()["content-range"]).toBe("bytes 1000-1023/1024");
  expect(await rest.body()).toEqual(video.data.subarray(1000));

  // Taken away while the page is still open: the old button is refused.
  await friendPage.goto(`/titles/${slug}`);
  await expect(albumLink(friendPage)).toBeVisible();
  const row = page.getByRole("listitem").filter({ hasText: friend.email });
  await row
    .getByRole("button", { name: admin.peoplePage.stopDownloads })
    .click();
  await expect(row).not.toContainText(admin.peoplePage.canDownload);
  await albumLink(friendPage).click();
  await expect(
    friendPage.getByText(messages.download.notAllowed),
  ).toBeVisible();
  await friendPage.goBack();
  await friendPage.reload();
  await expect(friendPage.getByRole("heading", { level: 1 })).toHaveText(name);
  await expect(albumLink(friendPage)).toHaveCount(0);
  await friendPage.context().close();
});
