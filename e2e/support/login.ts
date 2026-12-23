import type { Page } from "@playwright/test";
import { messages } from "../../src/messages/vi";
import type { Account } from "./accounts";

/** Fills the login form on the current page and submits it. */
export async function submitLogin(page: Page, account: Account) {
  await page.getByLabel(messages.auth.email).fill(account.email);
  await page.getByLabel(messages.auth.password).fill(account.password);
  await page.getByRole("button", { name: messages.auth.submit }).click();
}
