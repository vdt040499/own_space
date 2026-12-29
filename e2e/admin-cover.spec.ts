import { readFileSync } from "node:fs";
import { expect, test, type Locator, type Page } from "@playwright/test";
import sharp from "sharp";
import { messages } from "../src/messages/en";
import { READER_STATE } from "./support/accounts";
import { READY_TIMEOUT_MS, createVideo, pick, ready } from "./support/videos";

const { cover } = messages.admin;
/** 2 seconds of red, green and blue. This Chromium cannot play MP4 files. */
const VIDEO = readFileSync("e2e/support/three-colours.webm");

// Each test creates a title first, so the wait for READY needs room of its own.
test.describe.configure({ timeout: 90_000 });

type Colour = "red" | "green" | "blue";
const nameOf = (rgb: ArrayLike<number>): Colour =>
  (["red", "green", "blue"] as const)[
    [0, 1, 2].reduce((best, i) => (rgb[i]! > rgb[best]! ? i : best))
  ]!;

/** 1600 x 900: the left half red, the right half blue. */
const halves = () =>
  sharp({
    create: { width: 1600, height: 900, channels: 3, background: "#f00" },
  })
    .composite([
      {
        input: {
          create: { width: 800, height: 900, channels: 3, background: "#00f" },
        },
        left: 800,
        top: 0,
      },
    ])
    .png()
    .toBuffer();

const savedCover = (page: Page) =>
  page.getByRole("img", { name: cover.alt, exact: true });

/** The colours at the left and right edge of the cover that was saved. */
async function edges(page: Page): Promise<Colour[]> {
  const src = await savedCover(page).getAttribute("src");
  const file = await page.request.get(src!);
  const { data, info } = await sharp(await file.body())
    .raw()
    .toBuffer({ resolveWithObject: true });
  expect(info.width / info.height).toBeCloseTo(16 / 9, 1);
  const row = Math.floor(info.height / 2) * info.width;
  return [5, info.width - 5].map((x) =>
    nameOf(data.subarray((row + x) * info.channels)),
  );
}

async function save(page: Page) {
  const before = await savedCover(page).getAttribute("src");
  await page.getByRole("button", { name: cover.save }).click();
  await expect(page.getByText(cover.done)).toBeVisible();
  await expect(savedCover(page)).not.toHaveAttribute("src", before!);
}

/** A finished video that already has its automatic cover. */
async function videoWithCover(
  page: Page,
  name: string,
  info: Parameters<typeof createVideo>[2],
) {
  await createVideo(page, name, info);
  await pick(page, "clip.mp4");
  await ready(page);
  await expect(async () => {
    await page.reload();
    await expect(savedCover(page)).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: READY_TIMEOUT_MS });
}

/** Answers with the part a browser asks for, as the real address does. */
const serveVideo = (page: Page) =>
  page.route("**/video-file", (route) => {
    const range = /bytes=(\d+)-(\d*)/.exec(route.request().headers().range!);
    const from = Number(range?.[1] ?? 0);
    const to = Number(range?.[2] || VIDEO.length - 1);
    return route.fulfill({
      status: 206,
      contentType: "video/webm",
      headers: {
        "Accept-Ranges": "bytes",
        "Content-Range": `bytes ${from}-${to}/${VIDEO.length}`,
      },
      body: VIDEO.subarray(from, to + 1),
    });
  });

/** The colour of the frame on screen right now. */
const frameOnScreen = async (video: Locator) =>
  nameOf(
    await video.evaluate((element) => {
      const canvas = document.createElement("canvas");
      const context = canvas.getContext("2d")!;
      context.drawImage(element as HTMLVideoElement, 0, 0);
      return [...context.getImageData(5, 5, 1, 1).data];
    }),
  );

test("drag and zoom choose what the cover shows, then back to the video's thumbnail", async ({
  page,
}, info) => {
  await videoWithCover(page, "E2E Framing", info);
  const input = page.getByTestId("cover-input");
  const file = {
    name: "halves.png",
    mimeType: "image/png",
    buffer: await halves(),
  };

  // Not touched: the whole picture.
  await input.setInputFiles(file);
  await save(page);
  expect(await edges(page)).toEqual(["red", "blue"]);

  // Zoomed to a quarter of the width and dragged far to the left.
  await input.setInputFiles(file);
  await page.getByLabel(cover.zoom).fill("4");
  const box = (await page.getByTestId("cover-frame").boundingBox())!;
  const y = box.y + box.height / 2;
  await page.mouse.move(box.x + box.width - 10, y);
  await page.mouse.down();
  await page.mouse.move(box.x + 10, y, { steps: 5 });
  await page.mouse.up();
  await save(page);
  expect(await edges(page)).toEqual(["blue", "blue"]);
  await expect(savedCover(page)).not.toHaveAttribute("src", /\/auto-/);

  // Closed and opened again at once: the late "close" event of the first time
  // must not empty the dialog.
  await input.setInputFiles(file);
  await page.getByLabel(cover.zoom).waitFor();
  await page.evaluate(
    ([cancel, from]) => {
      const press = (name: string) =>
        [...document.querySelectorAll("button")]
          .find((button) => button.textContent === name)!
          .click();
      press(cancel!);
      press(from!);
    },
    [cover.cancel, cover.fromVideo],
  );
  await expect(
    page.getByRole("button", { name: cover.defaultStill }),
  ).toBeVisible();
  // The local provider's file is not a real video, and the page says so.
  await expect(page.getByText(cover.frameFailed)).toBeVisible();
  await page.getByRole("button", { name: cover.cancel }).click();

  // A change of mind: the provider's own thumbnail again.
  await page.getByRole("button", { name: cover.fromVideo }).click();
  await page.getByRole("button", { name: cover.defaultStill }).click();
  await save(page);
  await expect(savedCover(page)).toHaveAttribute("src", /\/auto-/);
});

test("the frame at the chosen second is on screen and becomes the cover", async ({
  page,
}, info) => {
  await serveVideo(page);
  await videoWithCover(page, "E2E Second", info);
  await page.getByRole("button", { name: cover.fromVideo }).click();
  const video = page.getByTestId("frame-video");
  const slider = page.getByLabel(cover.second);
  const use = page.getByRole("button", { name: cover.useFrame });
  const showing = (colour: Colour) =>
    expect(async () => {
      await expect(use).toBeEnabled({ timeout: 1000 });
      expect(await frameOnScreen(video)).toBe(colour);
    }).toPass({ timeout: 10_000 });

  await showing("red");
  await slider.fill("5");
  await showing("blue");
  await slider.fill("2.5");
  await showing("green");
  await page.getByRole("button", { name: cover.back }).click();
  await showing("red");
  await page.getByRole("button", { name: cover.forward }).click();
  await showing("green");

  await use.click();
  await save(page);
  expect(await edges(page)).toEqual(["green", "green"]);
});

test("a card has the colours of its cover while the picture loads", async ({
  page,
}, info) => {
  const name = info.retry ? `E2E Light ${info.retry}` : "E2E Light";
  await page.goto("/admin/titles/new");
  await page.getByLabel(messages.admin.fields.name, { exact: true }).fill(name);
  await page.getByRole("button", { name: messages.admin.save }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(name);
  await page.getByTestId("cover-input").setInputFiles({
    name: "red.png",
    mimeType: "image/png",
    buffer: await sharp({
      create: { width: 600, height: 900, channels: 3, background: "#f00" },
    })
      .png()
      .toBuffer(),
  });
  await page.getByRole("button", { name: cover.save }).click();
  await expect(page.getByText(cover.done)).toBeVisible();

  // The pictures never arrive.
  await page.route("**/covers/**", () => {});
  const art = page
    .getByRole("link", { name: new RegExp(name) })
    .locator("img.cover-light");
  // The colours are read right after the answer to "save".
  await expect(async () => {
    await page.goto("/admin", { waitUntil: "domcontentloaded" });
    await expect(art).toHaveAttribute("style", /--light-1/, { timeout: 1000 });
  }).toPass({ timeout: 10_000 });
  const { data } = await sharp(await art.screenshot())
    .resize(1, 1)
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  expect(nameOf(data)).toBe("red");
  expect(data[0]! - data[2]!).toBeGreaterThan(40);
});

test("a READER gets 403 for the pictures and the file", async ({ browser }) => {
  const reader = await browser.newContext({ storageState: READER_STATE });
  for (const file of ["stills", "video-file"]) {
    const answer = await reader.request.get(`/admin/titles/any/${file}`);
    expect(answer.status()).toBe(403);
  }
  await reader.close();
});
