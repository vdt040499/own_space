import { expect, test, type Page } from "@playwright/test";
import { routes } from "../src/lib/routes";
import { BUNNY_PLAYER_ORIGIN } from "../src/lib/video-hosts";
import { messages } from "../src/messages/en";
import type { Account } from "../e2e/support/accounts";
import { submitLogin } from "../e2e/support/login";
import { readProdAccounts } from "./env";

type Problems = { csp: string[]; console: string[] };

/**
 * Collects CSP violations and console errors of the site's own pages. The
 * listener is added to the top document only: what the Bunny player logs
 * inside its own frame is its business, but our CSP blocking that frame is
 * reported in the top document.
 */
async function watchProblems(page: Page, origin: string): Promise<Problems> {
  const problems: Problems = { csp: [], console: [] };
  await page.exposeFunction("__reportCsp", (text: string) => {
    problems.csp.push(text);
  });
  await page.addInitScript(() => {
    if (window !== window.top) return;
    document.addEventListener("securitypolicyviolation", (event) => {
      const report = (window as unknown as { __reportCsp(t: string): void })
        .__reportCsp;
      report(`${event.effectiveDirective} ${event.blockedURI}`);
    });
  });
  page.on("console", (message) => {
    if (message.type() !== "error") return;
    if (!message.location().url.startsWith(origin)) return;
    problems.console.push(message.text());
  });
  return problems;
}

function expectNoProblems(problems: Problems) {
  expect(problems.csp, "CSP violations").toEqual([]);
  expect(problems.console, "console errors").toEqual([]);
}

async function logIn(page: Page, account: Account) {
  await page.goto(routes.login);
  await submitLogin(page, account);
  await expect(page).toHaveURL(routes.home);
}

const accounts = readProdAccounts();

test("security headers are present", async ({ page }) => {
  const response = await page.goto(routes.login);
  const headers = response?.headers() ?? {};
  expect(headers["content-security-policy"]).toMatch(
    new RegExp(`frame-src [^;]*${BUNNY_PLAYER_ORIGIN.replaceAll(".", "\\.")}`),
  );
  expect(headers["strict-transport-security"]).toMatch(/max-age=\d+/);
  expect(headers["referrer-policy"]).toBe("strict-origin-when-cross-origin");
});

test("reader logs in, searches, opens a title and reads a chapter with no CSP violation", async ({
  page,
  baseURL,
}) => {
  const problems = await watchProblems(page, baseURL!);
  await logIn(page, accounts.reader);

  // Any published comic with a chapter will do: its card shows the latest
  // chapter, and a comic with none would have nothing to read.
  await page.goto(routes.browseWith({ type: "COMIC" }));
  const name = (
    await page
      .locator("[data-card]", { hasText: messages.title.chapter })
      .first()
      .locator("[data-card-name]")
      .innerText()
  ).trim();

  await page.goto(routes.search);
  await page.getByRole("searchbox").fill(name);
  await page.getByRole("button", { name: messages.search.submit }).click();
  await page
    .locator("[data-card]", {
      has: page.locator("[data-card-name]", { hasText: name }),
    })
    .first()
    .click();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();

  await page
    .getByRole("list", { name: messages.titleDetail.chapters })
    .getByRole("link")
    .first()
    .click();
  const first = page.getByTestId("reader-page").first().locator("img");
  await expect(first).toBeVisible();
  // The image came from the CDN, so storage, CDN and img-src all work.
  await expect
    .poll(() => first.evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBeGreaterThan(0);
  expectNoProblems(problems);
});

test("reader plays a video: the player iframe loads with no 403 and no CSP violation", async ({
  page,
  baseURL,
}) => {
  const problems = await watchProblems(page, baseURL!);
  const playerStatuses: number[] = [];
  // Only the player's page itself: Bunny answers 403 there when the token
  // or the domain is refused. A missing asset inside the player is not ours.
  page.on("response", (response) => {
    if (
      response.url().startsWith(BUNNY_PLAYER_ORIGIN) &&
      response.request().resourceType() === "document"
    ) {
      playerStatuses.push(response.status());
    }
  });
  await logIn(page, accounts.reader);

  await page.goto(routes.videos);
  await page.locator("[data-card]").first().click();
  const player = page.locator(`iframe[src^="${BUNNY_PLAYER_ORIGIN}"]`);
  await expect(player).toBeVisible();
  await expect.poll(() => playerStatuses.length).toBeGreaterThan(0);
  expect(playerStatuses.every((status) => status < 400)).toBe(true);
  expectNoProblems(problems);
});

test("admin opens the chapter and video upload pages with no CSP violation", async ({
  page,
  baseURL,
}) => {
  const problems = await watchProblems(page, baseURL!);
  await logIn(page, accounts.admin);

  // Opening these pages creates nothing; this test uploads nothing.
  await page.goto(routes.admin.home);
  await page
    .getByRole("link")
    // A comic row says "Comic · <count> chapters"; the attention list only
    // says "Chapter", so match the whole line.
    .filter({
      has: page.getByText(new RegExp(`^${messages.card.type.COMIC} · \\d+ `)),
    })
    .first()
    .click();
  await page.getByRole("link", { name: messages.admin.chapters.add }).click();
  await expect(page).toHaveURL(/\/chapters\/new$/);
  await expect(
    page.getByRole("button", { name: messages.admin.chapters.create }),
  ).toBeVisible();

  await page.goto(routes.admin.home);
  await page
    .getByRole("link")
    .filter({
      has: page.getByText(new RegExp(`^${messages.card.type.VIDEO}( ·|$)`)),
    })
    .first()
    .click();
  // A published video shows this note in place of the file picker, and a
  // finished site may have no other kind.
  await expect(
    page
      .getByTestId("video-input")
      .or(page.getByText(messages.admin.video.unpublishFirst)),
  ).toBeAttached();
  expectNoProblems(problems);
});

test("robots.txt disallows everything and pages send X-Robots-Tag", async ({
  page,
  request,
}) => {
  const robots = await request.get("/robots.txt");
  expect(await robots.text()).toContain("Disallow: /");
  const response = await page.goto(routes.login);
  expect(response?.headers()["x-robots-tag"]).toBe("noindex, nofollow");
});

test("a logged-out visitor is sent to login", async ({ page }) => {
  await page.goto(routes.home);
  await expect(page).toHaveURL(/\/login/);
});
