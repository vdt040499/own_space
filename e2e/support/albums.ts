import { expect, type Page, type TestInfo } from "@playwright/test";
import { messages } from "../../src/messages/en";
import { FIXTURES_DIR } from "./accounts";

const { admin } = messages;

const fixture = (name: string) => `${FIXTURES_DIR}/${name}`;

/** Creates a draft album with all details filled in, and stays on its page. */
export async function createAlbum(page: Page, base: string, info: TestInfo) {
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

/** Chooses files from the fixtures on an album's edit page. */
export const pickPhotos = (page: Page, ...files: string[]) =>
  page.getByTestId("photos-input").setInputFiles(files.map(fixture));

export const photoTiles = (page: Page) => page.getByTestId("photo-tile");
/** The pictures on the tiles; only processed photos have one. */
export const photoThumbs = (page: Page) => photoTiles(page).locator("img");
