import { expect, test } from "@playwright/test";

const WITH_LIGHT = [
  "/",
  "/titles/lantern-street",
  "/titles/behind-the-pages",
  "/titles/harbor-at-first-light",
];

test("the light of a cover is a gradient, and nothing is blurred", async ({
  page,
}) => {
  for (const path of [...WITH_LIGHT, "/browse"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    const seen = await page.evaluate(() => {
      const styles = [...document.querySelectorAll("main *")].map((element) =>
        getComputedStyle(element),
      );
      return {
        blurred: styles.filter(({ filter }) => filter.includes("blur")).length,
        lit: [...document.querySelectorAll("main .cover-light")].filter(
          (element) =>
            getComputedStyle(element).backgroundImage.includes("gradient"),
        ).length,
      };
    });
    expect(seen.blurred, path).toBe(0);
    if (WITH_LIGHT.includes(path)) {
      expect(seen.lit, path).toBeGreaterThan(0);
    }
  }
});
