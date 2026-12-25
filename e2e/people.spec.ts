import { expect, test, type Page } from "@playwright/test";
import { messages } from "../src/messages/en";
import {
  ADMIN_STATE,
  LOGGED_OUT_STATE,
  READER_STATE,
  type Account,
} from "./support/accounts";
import { submitLogin } from "./support/login";
import {
  addFriendHere,
  logInElsewhere,
  openPeople,
  randomEmail,
} from "./support/people";

const { peoplePage } = messages.admin;

test.use({ storageState: ADMIN_STATE });

const row = (page: Page, email: string) =>
  page.getByRole("listitem").filter({ hasText: email });

const button = (page: Page, account: Account, name: string) =>
  row(page, account.email).getByRole("button", { name, exact: true });

test("adds a friend who can log in", async ({ page, browser }) => {
  await openPeople(page);
  const friend = await addFriendHere(page, "Minh");
  expect(friend.password).toMatch(/^[a-kmnp-z2-9]{4}(-[a-kmnp-z2-9]{4}){3}$/);
  await expect(row(page, friend.email)).toContainText(peoplePage.neverActive);

  const elsewhere = await logInElsewhere(browser, friend);
  await elsewhere.context().close();

  await openPeople(page);
  await expect(page.getByTestId("new-password")).toHaveCount(0);
  await expect(row(page, friend.email)).toContainText(
    `1 ${peoplePage.devices.one}`,
  );
});

test("copies the login details as one message", async ({
  page,
  context,
  baseURL,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await openPeople(page);
  const friend = await addFriendHere(page, "Copy");
  await page.getByRole("button", { name: peoplePage.copy }).click();
  await expect(page.getByText(peoplePage.copied)).toBeVisible();
  const text = await page.evaluate(() => navigator.clipboard.readText());
  // Windows turns line ends into CRLF on its clipboard.
  expect(text.replaceAll("\r\n", "\n")).toBe(
    `${baseURL}\nEmail: ${friend.email}\nPassword: ${friend.password}`,
  );
});

test("says so when the login details cannot be copied", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", { value: undefined });
  });
  await openPeople(page);
  await addFriendHere(page, "No clipboard");
  await page.getByRole("button", { name: peoplePage.copy }).click();
  await expect(page.getByText(peoplePage.copyFailed)).toBeVisible();
});

test("refuses an email that is taken", async ({ page, browser }) => {
  await openPeople(page);
  const friend = await addFriendHere(page, "First");

  await page.getByLabel(peoplePage.name).fill("Second");
  await page.getByLabel(peoplePage.email).fill(friend.email.toUpperCase());
  await page.getByRole("button", { name: peoplePage.add, exact: true }).click();
  await expect(page.getByRole("main").getByRole("alert")).toHaveText(
    messages.admin.errors.email_taken,
  );
  // What was typed is still there to correct.
  await expect(page.getByLabel(peoplePage.name)).toHaveValue("Second");

  const elsewhere = await logInElsewhere(browser, friend);
  await elsewhere.context().close();
});

test("blocks and unblocks", async ({ page, browser }) => {
  await openPeople(page);
  const friend = await addFriendHere(page, "Lan");
  const elsewhere = await logInElsewhere(browser, friend);

  await button(page, friend, peoplePage.block).click();
  await expect(row(page, friend.email)).toContainText(peoplePage.blocked);
  await elsewhere.goto("/");
  await expect(elsewhere).toHaveURL(/\/login/);
  await submitLogin(elsewhere, friend);
  await expect(elsewhere.locator("form").getByRole("alert")).toHaveText(
    messages.auth.invalid,
  );

  await button(page, friend, peoplePage.unblock).click();
  await expect(button(page, friend, peoplePage.block)).toBeVisible();
  await submitLogin(elsewhere, friend);
  await expect(elsewhere).toHaveURL("/");
  await elsewhere.context().close();
});

test("asks before a new password and before deleting", async ({
  page,
  browser,
}) => {
  await openPeople(page);
  const friend = await addFriendHere(page, "Asked");
  // The password of the "Add" form goes with the reload.
  await openPeople(page);

  const questions: string[] = [];
  let answer = false;
  page.on("dialog", async (dialog) => {
    questions.push(dialog.message());
    await (answer ? dialog.accept() : dialog.dismiss());
  });

  await button(page, friend, peoplePage.newPassword).click();
  await button(page, friend, messages.admin.delete).click();
  expect(questions).toEqual([
    peoplePage.confirmNewPassword,
    peoplePage.confirmDelete,
  ]);
  const elsewhere = await logInElsewhere(browser, friend);

  answer = true;
  await button(page, friend, peoplePage.newPassword).click();
  const password = await row(page, friend.email)
    .getByTestId("new-password")
    .innerText();
  expect(password).not.toBe(friend.password);
  await elsewhere.goto("/");
  await expect(elsewhere).toHaveURL(/\/login/);
  await submitLogin(elsewhere, { email: friend.email, password });
  await expect(elsewhere).toHaveURL("/");

  await button(page, friend, messages.admin.delete).click();
  await expect(row(page, friend.email)).toHaveCount(0);
  await elsewhere.goto("/");
  await expect(elsewhere).toHaveURL(/\/login/);
  await elsewhere.context().close();
});

test("a new password also ends the wait after wrong ones", async ({
  page,
  browser,
}) => {
  test.slow();
  await openPeople(page);
  const friend = await addFriendHere(page, "Forgetful");
  const context = await browser.newContext({ storageState: LOGGED_OUT_STATE });
  const phone = await context.newPage();
  await phone.goto("/login");
  const alert = phone.locator("form").getByRole("alert");
  await expect(async () => {
    await submitLogin(phone, { ...friend, password: "forgotten" });
    await expect(alert).toHaveText(messages.auth.rateLimited, {
      timeout: 1000,
    });
  }).toPass();

  page.on("dialog", (dialog) => dialog.accept());
  await openPeople(page);
  await button(page, friend, peoplePage.newPassword).click();
  const password = await row(page, friend.email)
    .getByTestId("new-password")
    .innerText();
  await submitLogin(phone, { email: friend.email, password });
  await expect(phone).toHaveURL("/");
  await context.close();
});

test("a READER cannot add an account directly", async ({
  page,
  browser,
  baseURL,
}) => {
  // The hidden fields a browser without JavaScript would send with the form.
  const noScript = await browser.newContext({
    storageState: ADMIN_STATE,
    javaScriptEnabled: false,
  });
  const source = await noScript.newPage();
  await source.goto("/admin/people");
  const hidden = await source
    .locator('form:has(input[name="email"]) input[type="hidden"]')
    .evaluateAll((inputs) =>
      inputs.map((input) => {
        const { name, value } = input as HTMLInputElement;
        return [name, value] as const;
      }),
    );
  await noScript.close();
  expect(hidden.length).toBeGreaterThan(0);

  const send = (request: Page["request"], email: string) =>
    request.post("/admin/people", {
      headers: { origin: baseURL! },
      multipart: { ...Object.fromEntries(hidden), name: "Direct", email },
    });

  const reader = await browser.newContext({ storageState: READER_STATE });
  const refused = randomEmail();
  expect((await send(reader.request, refused)).status()).toBe(403);
  await reader.close();

  const nobody = await browser.newContext({ storageState: LOGGED_OUT_STATE });
  const unknown = randomEmail();
  await send(nobody.request, unknown);
  await nobody.close();

  // Control: the same request from the owner works, so it was well formed.
  const allowed = randomEmail();
  await send(page.request, allowed);
  await openPeople(page);
  await expect(row(page, allowed)).toHaveCount(1);
  await expect(row(page, refused)).toHaveCount(0);
  await expect(row(page, unknown)).toHaveCount(0);
});

test("explains a shared account", async ({ page }) => {
  await openPeople(page);
  // The e2e READER is a shared login, like the one friends used before.
  const shared = page
    .getByRole("listitem")
    .filter({ hasText: peoplePage.sharedHint });
  await expect(shared).toContainText(peoplePage.shared);
  await expect(shared).toContainText(peoplePage.devices.one);
  await expect(shared).not.toContainText(peoplePage.lastActive);
});

test("nothing scrolls sideways", async ({ page }) => {
  await openPeople(page);
  await addFriendHere(
    page,
    "A friend with quite a long name that has to wrap on a phone",
  );
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});
