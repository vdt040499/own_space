import { expect, test } from "@playwright/test";
import { messages } from "../src/messages/vi";
import { LOGGED_OUT_STATE, readE2eAccounts } from "./support/accounts";

// These tests start logged out.
test.use({ storageState: LOGGED_OUT_STATE });

async function logIn(
  page: import("@playwright/test").Page,
  email: string,
  password: string,
) {
  await page.getByLabel(messages.auth.email).fill(email);
  await page.getByLabel(messages.auth.password).fill(password);
  await page.getByRole("button", { name: messages.auth.submit }).click();
}

test("logged-out visitors are sent to login with a return path", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/login\?next=%2F$/);
});

test("a forged session cookie does not log anyone in", async ({
  page,
  context,
  baseURL,
}) => {
  await context.addCookies([
    { name: "os_session", value: "forged", url: baseURL! },
  ]);
  await page.goto("/");
  await expect(page).toHaveURL(/\/login/);
});

test("a wrong password shows one generic error", async ({ page }) => {
  const { reader } = readE2eAccounts();
  await page.goto("/login");
  await logIn(page, reader.email, "definitely not the password");
  await expect(page.locator("form").getByRole("alert")).toHaveText(
    messages.auth.invalid,
  );
});

test("login returns to the requested page", async ({ page }) => {
  const { reader } = readE2eAccounts();
  await page.goto("/login?next=/browse");
  await logIn(page, reader.email, reader.password);
  await expect(page).toHaveURL(/\/browse$/);
});

test("login never redirects off the site", async ({ page }) => {
  const { reader } = readE2eAccounts();
  await page.goto("/login?next=//evil.example");
  await logIn(page, reader.email, reader.password);
  await expect(page).toHaveURL("/");
});

test("logout ends the session", async ({ page }) => {
  const { reader } = readE2eAccounts();
  await page.goto("/login");
  await logIn(page, reader.email, reader.password);
  await expect(page).toHaveURL("/");
  await page.getByRole("button", { name: messages.auth.logout }).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.goto("/");
  await expect(page).toHaveURL(/\/login/);
});

test("crawlers are told to stay out", async ({ page, request }) => {
  const robots = await request.get("/robots.txt");
  expect(await robots.text()).toContain("Disallow: /");
  const response = await page.goto("/login");
  expect(response?.headers()["x-robots-tag"]).toBe("noindex, nofollow");
});

test("pages send the security headers", async ({ page }) => {
  const response = await page.goto("/login");
  const headers = response?.headers() ?? {};
  // Development also lists 'self' for the fake player.
  expect(headers["content-security-policy"]).toMatch(
    /frame-src [^;]*https:\/\/player\.mediadelivery\.net/,
  );
  expect(headers["referrer-policy"]).toBe("strict-origin-when-cross-origin");
  expect(headers["x-content-type-options"]).toBe("nosniff");
});

test("a login post from another origin does not create a session", async ({
  page,
  request,
}) => {
  const { reader } = readE2eAccounts();
  await page.goto("/login");
  // The form's hidden fields carry the Server Action id Next needs.
  const hidden = await page
    .locator("form input[type=hidden]")
    .evaluateAll((els) =>
      Object.fromEntries(
        els.map((el) => [
          (el as HTMLInputElement).name,
          (el as HTMLInputElement).value,
        ]),
      ),
    );
  const response = await request.post("/login", {
    multipart: { ...hidden, email: reader.email, password: reader.password },
    headers: { Origin: "https://evil.example" },
    maxRedirects: 0,
  });
  expect(response.headers()["set-cookie"] ?? "").not.toContain("os_session");
  expect(response.status()).not.toBe(303);
});
