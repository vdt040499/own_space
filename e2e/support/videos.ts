import { expect, type Page, type TestInfo } from "@playwright/test";
import { countLabel } from "../../src/lib/count-label";
import { slugify } from "../../src/lib/slug";
import { messages } from "../../src/messages/en";
import { FIXTURES_DIR } from "./accounts";

const { admin } = messages;
/** The local provider "encodes" for 3 s and the server checks every second. */
export const READY_TIMEOUT_MS = 30_000;

const fixture = (name: string) => `${FIXTURES_DIR}/${name}`;

/** Next keeps the page you came from in the DOM, hidden, so match what shows. */
export const shown = (page: Page, text: string) =>
  page.getByText(text, { exact: true }).filter({ visible: true });

/** Creates a draft video title with a new category, and stays on its page. */
export async function createVideo(page: Page, base: string, info: TestInfo) {
  const name = info.retry ? `${base} ${info.retry}` : base;
  await page.goto("/admin/categories");
  await page.getByLabel(admin.categoriesPage.name).first().fill(name);
  await page.getByRole("button", { name: admin.categoriesPage.add }).click();
  // Other tests add categories at the same time, so match this one by slug.
  await expect(
    page.getByText(
      `${slugify(name)} · ${countLabel(0, admin.categoriesPage.inUse)}`,
    ),
  ).toBeVisible();

  await page.goto("/admin/titles/new");
  await page.getByLabel(messages.card.type.VIDEO, { exact: true }).check();
  await page.getByLabel(admin.fields.name, { exact: true }).fill(name);
  await page.getByLabel(admin.fields.category).selectOption({ label: name });
  await page.getByLabel(admin.fields.ageRating).selectOption("ALL");
  await page
    .getByLabel(admin.fields.rightsNote)
    .fill("Original work by the owner");
  await page.getByRole("button", { name: admin.save }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(name);
  return name;
}

export const pick = (page: Page, file: string) =>
  page.getByTestId("video-input").setInputFiles(fixture(file));

export const ready = (page: Page) =>
  expect(shown(page, admin.status.READY)).toBeVisible({
    timeout: READY_TIMEOUT_MS,
  });
