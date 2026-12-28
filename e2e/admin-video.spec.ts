import { expect, test } from "@playwright/test";
import { NAME_THEMES } from "../src/lib/title-names";
import { messages } from "../src/messages/en";
import { READER_STATE } from "./support/accounts";
import {
  READY_TIMEOUT_MS,
  createVideo,
  pick,
  ready,
  shown,
} from "./support/videos";

const { admin } = messages;

// Each test creates a title first, so the wait for READY needs room of its own.
test.describe.configure({ timeout: 90_000 });

test("an upload becomes READY with no webhook", async ({ page }, testInfo) => {
  const name = await createVideo(page, "E2E Clip", testInfo);
  await pick(page, "clip.mp4");
  await ready(page);
  await expect(page.locator("iframe")).toBeVisible();

  // No cover was picked, so the video's own picture becomes the cover. It is
  // saved just after READY, so the page may need a reload to show it.
  const cover = page.getByRole("img", { name: admin.cover.alt });
  await expect(async () => {
    await page.reload();
    await expect(cover).toHaveAttribute("src", /\/auto-[0-9a-f-]+\.webp$/, {
      timeout: 1000,
    });
  }).toPass({ timeout: READY_TIMEOUT_MS });

  // One publish button, and the video is on the site.
  await page.getByRole("button", { name: admin.publish, exact: true }).click();
  await expect(
    page.getByRole("button", { name: admin.unpublish }),
  ).toBeVisible();
  await page.goto("/videos");
  await page.getByRole("link", { name }).filter({ hasText: "1:00" }).click();
  await expect(page.locator("iframe")).toHaveCount(1);
  await expect(page.locator("iframe")).toBeVisible();
});

test("finishes even if the browser is closed after the upload", async ({
  page,
  context,
}, testInfo) => {
  await createVideo(page, "E2E Closed", testInfo);
  const url = page.url();
  // Let the upload be prepared, then block every later action, so nothing in
  // this browser can tell the server the upload finished.
  let actions = 0;
  await page.route("**/admin/titles/**", (route) =>
    route.request().method() === "POST" && ++actions > 1
      ? route.abort()
      : route.continue(),
  );
  const sent = page.waitForResponse(
    (response) => response.request().method() === "PATCH",
  );
  await pick(page, "clip.mp4");
  await sent;
  await page.close();

  const later = await context.newPage();
  await expect
    .poll(
      async () => {
        await later.goto(url);
        // Count only once the page has replaced its loading skeleton.
        await later.getByRole("heading", { level: 1 }).waitFor();
        return shown(later, admin.status.READY).count();
      },
      { timeout: READY_TIMEOUT_MS },
    )
    .toBe(1);
});

test("shows why a video failed and accepts another file", async ({
  page,
}, testInfo) => {
  await createVideo(page, "E2E Broken", testInfo);
  await pick(page, "fail.mp4");
  await expect(shown(page, admin.videoErrors.encode_failed)).toBeVisible({
    timeout: READY_TIMEOUT_MS,
  });
  await pick(page, "clip.mp4");
  await ready(page);
});

test("resumes after a dropped connection without a second video", async ({
  page,
}, testInfo) => {
  await createVideo(page, "E2E Dropped", testInfo);
  let created = 0;
  let chunks = 0;
  await page.route("**/dev-video/upload**", (route) => {
    const method = route.request().method();
    if (method === "POST") created += 1;
    return method === "PATCH" && ++chunks === 1
      ? route.abort()
      : route.continue();
  });
  await pick(page, "clip.mp4");
  await ready(page);
  expect(chunks).toBeGreaterThan(1);
  expect(created).toBe(1);
});

test("a new video is named with one tap, on a phone too", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto("/admin/titles/new");
  const ideas = page.getByRole("region", { name: admin.nameIdeas.heading });
  const buttons = ideas.getByRole("listitem").getByRole("button");
  await expect(page.getByLabel("Romance")).toBeVisible();
  await expect(ideas).toHaveCount(0);

  await page.getByLabel(messages.card.type.VIDEO, { exact: true }).check();
  await page.getByLabel("Romance").check();
  await expect(buttons).toHaveCount(5);
  const first = await buttons.allTextContents();
  for (const name of first) expect(NAME_THEMES.couple.names).toContain(name);

  await ideas.getByRole("button", { name: admin.nameIdeas.more }).click();
  await expect(buttons.first()).not.toHaveText(first[0]!);
  const picked = (await buttons.first().textContent())!;
  expect(first).not.toContain(picked);
  await buttons.first().click();
  await expect(buttons.first()).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByLabel(admin.fields.name, { exact: true })).toHaveValue(
    picked,
  );
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    ),
  ).toBeLessThanOrEqual(0);

  await page.getByRole("button", { name: admin.save }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(picked);
});

test("a READER gets 403 on the category page", async ({ browser }) => {
  const reader = await browser.newContext({ storageState: READER_STATE });
  const page = await reader.newPage();
  const response = await page.goto("/admin/categories");
  expect(response?.status()).toBe(403);
  await reader.close();
});
