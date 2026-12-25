import type { Page } from "@playwright/test";
import { messages } from "../../src/messages/en";
import type { Account } from "./accounts";

/**
 * Fills the login form on the current page and submits it. Exact names: after
 * a log-out in the same tab, Next.js keeps the Account page there, hidden.
 */
export async function submitLogin(page: Page, account: Account) {
  await page
    .getByLabel(messages.auth.email, { exact: true })
    .fill(account.email);
  await page
    .getByLabel(messages.auth.password, { exact: true })
    .fill(account.password);
  await page.getByRole("button", { name: messages.auth.submit }).click();
}
