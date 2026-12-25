import { expect, test } from "@playwright/test";
import { messages } from "../src/messages/en";
import { E2E_CONTACT_EMAIL } from "./support/contact";

test("the footer links to the terms page, which shows the contact address", async ({
  page,
}) => {
  await page.goto("/");
  await page
    .getByRole("contentinfo")
    .getByRole("link", { name: messages.terms.link })
    .click();
  await expect(page).toHaveURL(/\/terms$/);
  await expect(
    page.getByRole("heading", { level: 1, name: messages.terms.title }),
  ).toBeVisible();
  // What the site stores about a friend.
  await expect(page.getByText(messages.terms.paragraphs[2])).toBeVisible();
  await expect(
    page.getByRole("link", { name: E2E_CONTACT_EMAIL }),
  ).toHaveAttribute("href", `mailto:${E2E_CONTACT_EMAIL}`);
});

test("the terms page has no horizontal scroll", async ({ page }) => {
  await page.goto("/terms");
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});
