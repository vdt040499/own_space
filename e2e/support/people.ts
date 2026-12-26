import { randomUUID } from "node:crypto";
import {
  expect,
  type Browser,
  type Page,
  type ViewportSize,
} from "@playwright/test";
import { messages } from "../../src/messages/en";
import { ADMIN_STATE, LOGGED_OUT_STATE, type Account } from "./accounts";
import { submitLogin } from "./login";

const { peoplePage } = messages.admin;

/** An address nobody else in this run uses. */
export const randomEmail = () => `friend-${randomUUID()}@example.com`;

/** React's own mark on every element it controls. */
const REACT_MARK = "__reactProps$";

/**
 * Opens the People page and waits until React runs its forms: before that, a
 * button acts without asking first.
 */
export async function openPeople(page: Page) {
  await page.goto("/admin/people");
  await expect(
    page.getByRole("heading", { name: peoplePage.title, exact: true }),
  ).toBeVisible();
  await expect
    .poll(() =>
      page
        .getByRole("main")
        .locator("form")
        .evaluateAll(
          (forms, mark) =>
            forms.length > 0 &&
            forms.every((form) =>
              Object.keys(form).some((key) => key.startsWith(mark)),
            ),
          REACT_MARK,
        ),
    )
    .toBe(true);
}

/** Adds a friend on the open People page and reads the password it shows. */
export async function addFriendHere(
  page: Page,
  name: string,
): Promise<Account> {
  const email = randomEmail();
  await page.getByLabel(peoplePage.name).fill(name);
  await page.getByLabel(peoplePage.email).fill(email);
  await page.getByRole("button", { name: peoplePage.add, exact: true }).click();
  await expect(page.getByText(email).first()).toBeVisible();
  const password = await page.getByTestId("new-password").innerText();
  return { email, password };
}

/** Adds a friend the way the owner does, on the People page. */
export async function addFriend(
  browser: Browser,
  name: string,
): Promise<Account> {
  const owner = await browser.newContext({ storageState: ADMIN_STATE });
  const page = await owner.newPage();
  await openPeople(page);
  const account = await addFriendHere(page, name);
  await owner.close();
  return account;
}

/** Turns the download permission on, on the open People page. */
export async function allowDownloads(page: Page, { email }: Account) {
  const row = page.getByRole("listitem").filter({ hasText: email });
  await row.getByRole("button", { name: peoplePage.allowDownloads }).click();
  await expect(row).toContainText(peoplePage.canDownload);
}

/**
 * A new, separate browser where this account has just logged in.
 *
 * @param viewport - From the test, when it looks at the layout.
 */
export async function logInElsewhere(
  browser: Browser,
  account: Account,
  viewport?: ViewportSize | null,
) {
  const context = await browser.newContext({
    storageState: LOGGED_OUT_STATE,
    ...(viewport ? { viewport } : {}),
  });
  const page = await context.newPage();
  await page.goto("/login");
  await submitLogin(page, account);
  await expect(page).toHaveURL("/");
  return page;
}
