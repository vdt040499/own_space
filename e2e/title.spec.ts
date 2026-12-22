import { expect, test } from "@playwright/test";
import { messages } from "../src/messages/vi";

const PROGRESS_KEY = "os.progress.v1";

test("details page shows the title, rights note and age rating", async ({
  page,
}) => {
  await page.goto("/titles/lantern-street");
  await expect(
    page.getByRole("heading", { level: 1, name: "Lantern Street" }),
  ).toBeVisible();
  await expect(
    page.getByText("Original work by Own Space (sample data)"),
  ).toBeVisible();
  await expect(
    page.getByText(messages.titleDetail.ageRating.ALL),
  ).toBeVisible();
});

test("chapters are listed in ascending order, including 2.5", async ({
  page,
}) => {
  await page.goto("/titles/lantern-street");
  const items = page.getByRole("list", {
    name: messages.titleDetail.chapters,
  });
  // toHaveText waits for the list; reading it at once can catch the skeleton.
  await expect(items.getByRole("link")).toHaveText([
    "Chương 1",
    "Chương 2",
    "Chương 2.5",
    "Chương 3",
    "Chương 4",
    "Chương 5",
    "Chương 6",
    "Chương 7",
  ]);
});

test("a chapter that is not published is not listed", async ({ page }) => {
  await page.goto("/titles/wind-knight");
  const items = page.getByRole("list", {
    name: messages.titleDetail.chapters,
  });
  await expect(items.getByRole("link")).toHaveCount(6);
});

test("read from start opens chapter 1", async ({ page }) => {
  await page.goto("/titles/lantern-street");
  const start = page.getByRole("link", {
    name: messages.titleDetail.readFromStart,
  });
  await expect(start).toHaveAttribute(
    "href",
    "/titles/lantern-street/chapters/1",
  );
});

test("saved progress turns the button into continue", async ({ page }) => {
  await page.addInitScript(
    ([key]) =>
      localStorage.setItem(
        key!,
        JSON.stringify({
          "lantern-street": {
            titleName: "Lantern Street",
            type: "COMIC",
            chapterNumber: 3,
            page: 4,
            updatedAt: Date.now(),
          },
        }),
      ),
    [PROGRESS_KEY],
  );
  await page.goto("/titles/lantern-street");
  const cont = page.getByRole("link", {
    name: `${messages.titleDetail.continueChapter} 3`,
  });
  await expect(cont).toHaveAttribute(
    "href",
    "/titles/lantern-street/chapters/3#page-4",
  );
});

test("progress for a chapter that no longer exists falls back to the start", async ({
  page,
}) => {
  await page.addInitScript(
    ([key]) =>
      localStorage.setItem(
        key!,
        JSON.stringify({
          "lantern-street": {
            titleName: "Lantern Street",
            type: "COMIC",
            chapterNumber: 99,
            page: 1,
            updatedAt: Date.now(),
          },
        }),
      ),
    [PROGRESS_KEY],
  );
  await page.goto("/titles/lantern-street");
  await expect(
    page.getByRole("link", { name: messages.titleDetail.readFromStart }),
  ).toBeVisible();
});

test("draft and unknown titles show the Vietnamese 404", async ({ page }) => {
  for (const slug of ["unpublished-draft", "nope", "Not%20A%20Slug!"]) {
    // Streaming has already sent a 200 status when notFound() runs, so this
    // checks what the reader sees, not the status code.
    await page.goto(`/titles/${slug}`);
    await expect(page.getByText(messages.notFound.title)).toBeVisible();
  }
});

test("a video lists its published episodes as links with a duration", async ({
  page,
}) => {
  await page.goto("/titles/behind-the-pages");
  const items = page.getByRole("list", {
    name: messages.titleDetail.episodes,
  });
  await expect(items.getByRole("link")).toHaveCount(6);
  await expect(items.getByRole("link").first()).toContainText("1:00");
  await expect(
    page.getByRole("link", { name: messages.titleDetail.watchFromStart }),
  ).toHaveAttribute("href", "/titles/behind-the-pages/episodes/1");
});
