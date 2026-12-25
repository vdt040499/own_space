import { expect, test } from "@playwright/test";
import { messages } from "../src/messages/en";
import { submitLogin } from "./support/login";
import { addFriend, logInElsewhere } from "./support/people";

const { account } = messages;

test("changing the password logs out the other devices", async ({
  browser,
}) => {
  // Three separate browsers and four logins.
  test.slow();
  const friend = await addFriend(browser, "Minh");
  const phone = await logInElsewhere(browser, friend);
  const laptop = await logInElsewhere(browser, friend);

  await phone.goto("/account");
  await expect(phone.getByRole("main")).toContainText(friend.email);
  const password = "a password of my own";
  const current = phone.getByLabel(account.currentPassword);
  const next = phone.getByLabel(account.newPassword);
  const save = phone.getByRole("button", { name: account.save });

  await current.fill("not the password");
  await next.fill(password);
  await save.click();
  await expect(phone.getByRole("main").getByRole("alert")).toHaveText(
    account.wrongPassword,
  );

  await current.fill(friend.password);
  await next.fill(password);
  await save.click();
  await expect(phone.getByText(account.saved)).toBeVisible();

  await phone.goto("/");
  await expect(phone).toHaveURL("/");
  await laptop.goto("/");
  await expect(laptop).toHaveURL(/\/login/);
  await submitLogin(laptop, friend);
  await expect(laptop.locator("form").getByRole("alert")).toHaveText(
    messages.auth.invalid,
  );
  await submitLogin(laptop, { email: friend.email, password });
  await expect(laptop).toHaveURL("/");

  await phone.context().close();
  await laptop.context().close();
});

test("the shared account cannot change its password", async ({ page }) => {
  // The e2e READER is a shared login.
  await page.goto("/account");
  await expect(page.getByText(account.shared)).toBeVisible();
  await expect(page.locator('input[type="password"]')).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: messages.auth.logout }),
  ).toBeVisible();
});

test("the account page has no horizontal scroll", async ({ page }) => {
  await page.goto("/account");
  await expect(
    page.getByRole("heading", { level: 1, name: account.title }),
  ).toBeVisible();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});
