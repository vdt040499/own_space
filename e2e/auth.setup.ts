import { expect, test as setup } from "@playwright/test";
import { messages } from "../src/messages/vi";
import {
  ADMIN_STATE,
  READER_STATE,
  readE2eAccounts,
  type Account,
} from "./support/accounts";

async function logInAndSave(
  page: import("@playwright/test").Page,
  account: Account,
  statePath: string,
) {
  await page.goto("/login");
  await page.getByLabel(messages.auth.email).fill(account.email);
  await page.getByLabel(messages.auth.password).fill(account.password);
  await page.getByRole("button", { name: messages.auth.submit }).click();
  await expect(page).toHaveURL("/");
  await page.context().storageState({ path: statePath });
}

setup("log in as the reader", async ({ page }) => {
  await logInAndSave(page, readE2eAccounts().reader, READER_STATE);
});

setup("log in as the admin", async ({ page }) => {
  await logInAndSave(page, readE2eAccounts().admin, ADMIN_STATE);
});
