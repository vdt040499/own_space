import { expect, test } from "@playwright/test";
import { messages } from "../src/messages/en";
import { ADMIN_STATE, LOGGED_OUT_STATE } from "./support/accounts";

/** Two lines of the name would be taller than this. */
const ONE_LINE_PX = 40;

type ManifestIcon = { src: string; sizes: string; type: string };

test("the header shows the logo beside the name", async ({ page }) => {
  await page.goto("/");
  const home = page
    .getByRole("banner")
    .getByRole("link", { name: messages.siteName, exact: true });
  await expect(home.getByTestId("site-logo")).toBeVisible();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});

test.describe("as the owner", () => {
  test.use({ storageState: ADMIN_STATE });

  test("the name stays on one line in the admin menu", async ({ page }) => {
    await page.goto("/admin");
    const home = page
      .getByRole("banner")
      .getByRole("link", { name: messages.siteName });
    await expect(home.getByTestId("site-logo")).toBeVisible();
    const { height } = (await home.boundingBox())!;
    expect(height).toBeLessThan(ONE_LINE_PX);
  });
});

test.describe("logged out", () => {
  test.use({ storageState: LOGGED_OUT_STATE });

  test("the login page shows the logo and every icon loads", async ({
    page,
    request,
  }) => {
    await page.goto("/login");
    await expect(page.getByTestId("site-logo")).toBeVisible();

    const hrefs = async (rel: string) =>
      page
        .locator(`link[rel="${rel}"]`)
        .evaluateAll((links) =>
          links.map((link) => (link as HTMLLinkElement).href),
        );
    const icons = [
      ...(await hrefs("icon")),
      ...(await hrefs("apple-touch-icon")),
    ];
    const names = icons.map((href) => new URL(href).pathname).sort();
    expect(names).toHaveLength(3);
    expect(names[0]).toMatch(/^\/apple-icon.*\.png$/);
    expect(names[1]).toBe("/favicon.ico");
    expect(names[2]).toMatch(/^\/icon.*\.svg$/);

    const [manifestHref] = await hrefs("manifest");
    const manifest = await request.get(manifestHref!, { maxRedirects: 0 });
    expect(manifest.status()).toBe(200);
    const { icons: homeScreen } = (await manifest.json()) as {
      icons: ManifestIcon[];
    };
    expect(homeScreen.map(({ sizes }) => sizes)).toEqual([
      "192x192",
      "512x512",
      "512x512",
    ]);

    for (const url of [...icons, ...homeScreen.map(({ src }) => src)]) {
      const response = await request.get(url, { maxRedirects: 0 });
      expect(response.status(), url).toBe(200);
      expect(response.headers()["content-type"], url).toMatch(/^image\//);
    }
  });
});
