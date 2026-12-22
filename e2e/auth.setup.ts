import { expect, test as setup } from "@playwright/test";
import { messages } from "../src/messages/vi";
import { READER_STATE, readE2eAccounts } from "./support/accounts";

setup("log in as the reader", async ({ page }) => {
  const { reader } = readE2eAccounts();
  await page.goto("/login");
  await page.getByLabel(messages.auth.email).fill(reader.email);
  await page.getByLabel(messages.auth.password).fill(reader.password);
  await page.getByRole("button", { name: messages.auth.submit }).click();
  await expect(page).toHaveURL("/");
  await page.context().storageState({ path: READER_STATE });
});
