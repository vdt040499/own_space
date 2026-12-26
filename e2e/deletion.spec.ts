import { expect, test } from "@playwright/test";
import { countLabel } from "../src/lib/count-label";
import { messages } from "../src/messages/en";
import { ADMIN_STATE } from "./support/accounts";

const { admin } = messages;

test.use({ storageState: ADMIN_STATE });

// The comic stays a draft, so the catalog tests never see it.
test("asks before a comic goes with its chapters", async ({
  page,
  browser,
}, info) => {
  const name = `E2E Delete ${info.project.name} ${info.retry}`;
  await page.goto("/admin/titles/new");
  await page.getByLabel(admin.fields.name, { exact: true }).fill(name);
  await page.getByRole("button", { name: admin.save }).click();
  const heading = page.getByRole("heading", { level: 1 });
  await expect(heading).toHaveText(name);
  const titlePage = page.url();
  for (let chapter = 1; chapter <= 2; chapter++) {
    await page.goto(titlePage);
    await page.getByRole("link", { name: admin.chapters.add }).click();
    await page.getByRole("button", { name: admin.chapters.create }).click();
    await expect(page).toHaveURL(/\/admin\/chapters\/[^/]+$/);
  }

  // Before React runs, the form would post without asking.
  const noScript = await browser.newContext({
    storageState: ADMIN_STATE,
    javaScriptEnabled: false,
  });
  const early = await noScript.newPage();
  await early.goto(titlePage);
  await expect(
    early.locator("button", { hasText: admin.delete }),
  ).toBeDisabled();
  await noScript.close();

  const asked: string[] = [];
  const pressDelete = async (answer: "accept" | "dismiss") => {
    page.once("dialog", async (dialog) => {
      asked.push(dialog.message());
      await dialog[answer]();
    });
    await page.getByRole("button", { name: admin.delete, exact: true }).click();
  };
  const question = countLabel(2, admin.chapters.deletedWithComic);

  await page.goto(titlePage);
  await pressDelete("dismiss");
  expect(asked).toEqual([question]);
  await page.reload();
  await expect(heading).toHaveText(name);

  await pressDelete("accept");
  await expect(page).toHaveURL(/\/admin$/);
  expect(asked).toEqual([question, question]);
  await page.goto(titlePage);
  await expect(page.getByText(messages.notFound.title)).toBeVisible();
});

test("the admin home mentions files that are still in storage", async ({
  page,
}) => {
  await page.goto("/admin");
  await expect(
    page.getByText(countLabel(2, admin.leftoverFiles)),
  ).toBeVisible();
});
