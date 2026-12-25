import { expect, test } from "@playwright/test";
import { messages } from "../src/messages/en";
import { ADMIN_STATE, LOGGED_OUT_STATE } from "./support/accounts";

const ADMIN_PATHS = [
  "/admin",
  "/admin/genres",
  "/admin/devices",
  "/admin/people",
  "/admin/titles/new",
];

test.describe("a READER", () => {
  for (const path of ADMIN_PATHS) {
    test(`gets 403 on ${path}`, async ({ page }) => {
      const response = await page.goto(path);
      expect(response?.status()).toBe(403);
      await expect(page.getByText(messages.forbidden.title)).toBeVisible();
    });
  }

  test("does not see the admin link in the site header", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("banner")).toBeVisible();
    await expect(
      page.getByRole("banner").getByRole("link", { name: messages.admin.link }),
    ).toHaveCount(0);
  });
});

test.describe("a logged-out visitor", () => {
  test.use({ storageState: LOGGED_OUT_STATE });

  test("is sent to login from /admin", async ({ page }) => {
    await page.goto("/admin");
    await expect(page).toHaveURL(/\/login\?next=%2Fadmin$/);
  });

  test("is sent to login with a forged cookie too", async ({
    page,
    context,
    baseURL,
  }) => {
    await context.addCookies([
      { name: "os_session", value: "forged", url: baseURL! },
    ]);
    await page.goto("/admin");
    await expect(page).toHaveURL(/\/login/);
  });
});

test.describe("an ADMIN", () => {
  test.use({ storageState: ADMIN_STATE });

  test("sees the admin header", async ({ page }) => {
    const response = await page.goto("/admin");
    expect(response?.status()).toBe(200);
    await expect(
      page.getByRole("navigation", { name: messages.admin.nav }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: messages.admin.genres }),
    ).toBeVisible();
  });

  test("sees the admin link in the site header", async ({ page }) => {
    await page.goto("/");
    await expect(
      page.getByRole("banner").getByRole("link", { name: messages.admin.link }),
    ).toBeVisible();
  });
});
