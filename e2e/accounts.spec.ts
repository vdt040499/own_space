import { expect, test, type Page } from "@playwright/test";
import { messages } from "../src/messages/en";
import {
  LOGGED_OUT_STATE,
  readE2eAccounts,
  type Account,
} from "./support/accounts";
import { submitLogin } from "./support/login";
import { addFriend, logInElsewhere } from "./support/people";
import { scrollUntilSaved } from "./support/reading";

const { account } = messages;
const SLUG = "wind-knight";
const COMIC = `/titles/${SLUG}`;
const CHAPTER = 3;
const CONTINUE = `${messages.titleDetail.continueChapter} ${CHAPTER}`;
const SYNC_PATH = "/api/progress";
/** The development server may still have to compile the next page. */
const NAVIGATION_MS = 20_000;

const recentRow = (page: Page) =>
  page.getByRole("region", { name: messages.home.recentlyViewed });

const syncAnswer = (page: Page) =>
  page.waitForResponse(
    (response) => response.url().endsWith(SYNC_PATH) && response.ok(),
  );

/** Reads chapter 3 up to a page, until the browser has saved that place. */
async function readTo(page: Page, position: number) {
  await page.goto(`${COMIC}/chapters/${CHAPTER}`);
  await scrollUntilSaved(page, SLUG, position);
}

/** Back to the comic's page, by the arrow, as a reader would. */
async function leaveReader(page: Page) {
  // The bars are hidden while reading on; scrolling up brings them back.
  await page.evaluate(() => window.scrollBy(0, -2));
  await page.getByRole("link", { name: messages.reader.back }).click();
  await expect(page).toHaveURL(new RegExp(`${COMIC}$`), {
    timeout: NAVIGATION_MS,
  });
}

/** Logs out through the header, without reloading the tab. */
async function logOutHere(page: Page) {
  await page
    .getByRole("banner")
    .getByRole("link", { name: account.title })
    .click();
  await page
    .getByRole("main")
    .getByRole("button", { name: messages.auth.logout })
    .click();
  await expect(page).toHaveURL(/\/login$/);
}

/** Collects the account named in every progress request of this tab. */
function watchSyncs(page: Page): string[] {
  const accountIds: string[] = [];
  page.on("request", (request) => {
    if (new URL(request.url()).pathname !== SYNC_PATH) return;
    const body = request.postDataJSON() as { accountId: string };
    accountIds.push(body.accountId);
  });
  return accountIds;
}

test("continues on another device", async ({ browser }) => {
  test.slow();
  const friend = await addFriend(browser, "Minh");
  const phone = await logInElsewhere(browser, friend);
  await readTo(phone, 5);
  const saved = syncAnswer(phone);
  await leaveReader(phone);
  await saved;

  const laptop = await logInElsewhere(browser, friend);
  const card = recentRow(laptop).getByRole("link", { name: /Wind Knight/ });
  await expect(card).toHaveAttribute(
    "href",
    new RegExp(`${COMIC}/chapters/${CHAPTER}#page-5$`),
  );
  await laptop.goto(COMIC);
  await expect(laptop.getByRole("link", { name: CONTINUE })).toBeVisible();

  await phone.context().close();
  await laptop.context().close();
});

test("a tab left open catches up when someone comes back to it", async ({
  browser,
}) => {
  test.slow();
  const friend = await addFriend(browser, "Minh");
  const phone = await logInElsewhere(browser, friend);
  await readTo(phone, 2);
  await leaveReader(phone);
  await phone.goto("/");
  const card = recentRow(phone).getByRole("link", { name: /Wind Knight/ });
  await expect(card).toHaveAttribute("href", /#page-2$/);

  const laptop = await logInElsewhere(browser, friend);
  await readTo(laptop, 5);
  const saved = syncAnswer(laptop);
  await leaveReader(laptop);
  await saved;

  // What the phone's browser says when its tab is shown again.
  await phone.evaluate(() =>
    document.dispatchEvent(new Event("visibilitychange")),
  );
  await expect(card).toHaveAttribute("href", /#page-5$/);

  await phone.context().close();
  await laptop.context().close();
});

test("two friends in one tab stay apart", async ({ browser }) => {
  test.slow();
  const first = await addFriend(browser, "Minh");
  const second = await addFriend(browser, "Lan");
  const page = await logInElsewhere(browser, first);
  const accountIds = watchSyncs(page);
  await readTo(page, 2);
  const saved = syncAnswer(page);
  await leaveReader(page);
  await saved;
  await expect(page.getByRole("link", { name: CONTINUE })).toBeVisible();
  const firstId = accountIds[0];
  expect(firstId).toBeTruthy();

  await logOutHere(page);
  accountIds.length = 0;
  await submitLogin(page, second);
  await expect(page).toHaveURL("/");
  await expect.poll(() => accountIds.length).toBeGreaterThan(0);
  await expect(
    page.getByRole("heading", { name: messages.home.newComics }),
  ).toBeVisible();
  await expect(recentRow(page)).toHaveCount(0);
  // Back to the comic page the first friend had open, without a reload.
  const comic = new RegExp(`${COMIC}$`);
  for (let step = 0; step < 4 && !comic.test(page.url()); step++) {
    const before = page.url();
    await page.goBack();
    await expect(page).not.toHaveURL(before);
  }
  await expect(page).toHaveURL(comic);
  await expect(
    page.getByRole("link", { name: messages.titleDetail.readFromStart }),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: CONTINUE })).toHaveCount(0);
  expect(accountIds).not.toContain(firstId);
  await page.context().close();
});

test("old history comes along to a friend's own account", async ({
  browser,
}) => {
  test.slow();
  const { reader } = readE2eAccounts();
  const friend = await addFriend(browser, "Minh");
  const phone = await logInElsewhere(browser, reader);
  await readTo(phone, 4);
  await leaveReader(phone);
  await logOutHere(phone);

  const saved = syncAnswer(phone);
  await submitLogin(phone, friend);
  await saved;
  const place = new RegExp(`${COMIC}/chapters/${CHAPTER}#page-4$`);
  const cardOn = (page: Page) =>
    recentRow(page).getByRole("link", { name: /Wind Knight/ });
  await expect(cardOn(phone)).toHaveAttribute("href", place);
  await phone.context().close();

  const laptop = await logInElsewhere(browser, friend);
  await expect(cardOn(laptop)).toHaveAttribute("href", place);
  await laptop.context().close();
});

test("the shared account sends nothing", async ({ page, baseURL }) => {
  // The e2e READER is a shared login.
  const accountIds = watchSyncs(page);
  await readTo(page, 3);
  await leaveReader(page);
  await expect(page.getByRole("link", { name: CONTINUE })).toBeVisible();
  await page.goto("/");
  await expect(recentRow(page)).toBeVisible();
  expect(accountIds).toEqual([]);

  const direct = await page.request.post(SYNC_PATH, {
    headers: { origin: baseURL! },
    data: { accountId: "anyone", entries: [] },
  });
  expect(direct.status()).toBe(403);
});

test("reading works while the server does not answer", async ({ browser }) => {
  test.slow();
  const friend: Account = await addFriend(browser, "Minh");
  const context = await browser.newContext({ storageState: LOGGED_OUT_STATE });
  await context.route(`**${SYNC_PATH}`, (route) => route.abort());
  const page = await context.newPage();
  await page.goto("/login");
  await submitLogin(page, friend);
  await expect(page).toHaveURL("/");
  await readTo(page, 2);
  await leaveReader(page);
  await expect(page.getByRole("link", { name: CONTINUE })).toBeVisible();
  await context.close();
});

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
