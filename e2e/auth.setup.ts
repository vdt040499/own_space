import { expect, test as setup } from "@playwright/test";
import {
  ADMIN_STATE,
  READER_STATE,
  readE2eAccounts,
  type Account,
} from "./support/accounts";
import { submitLogin } from "./support/login";

async function logInAndSave(
  page: import("@playwright/test").Page,
  account: Account,
  statePath: string,
) {
  await page.goto("/login");
  await submitLogin(page, account);
  await expect(page).toHaveURL("/");
  await page.context().storageState({ path: statePath });
}

setup("log in as the reader", async ({ page }) => {
  await logInAndSave(page, readE2eAccounts().reader, READER_STATE);
});

setup("log in as the admin", async ({ page }) => {
  await logInAndSave(page, readE2eAccounts().admin, ADMIN_STATE);
});
