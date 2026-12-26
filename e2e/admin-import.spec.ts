import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import {
  expect,
  test,
  type APIRequestContext,
  type Page,
  type PlaywrightWorkerArgs,
} from "@playwright/test";
import { messages } from "../src/messages/en";
import {
  FIXTURES_DIR,
  LOGGED_OUT_STATE,
  READER_STATE,
} from "./support/accounts";

const { admin } = messages;
const READY_TIMEOUT_MS = 60_000;

test.describe.configure({ timeout: 120_000 });

/** Next keeps the page you came from in the DOM, hidden, so match what shows. */
const shown = (page: Page, text: string) =>
  page.getByText(text, { exact: true }).filter({ visible: true });

/** Connects an app and calls the API like it: with a token, without cookies. */
async function connect(
  page: Page,
  playwright: PlaywrightWorkerArgs["playwright"],
  name: string,
) {
  await page.goto("/admin/devices");
  await page.getByLabel(admin.devicesPage.name).fill(name);
  await page.getByRole("button", { name: admin.devicesPage.add }).click();
  const code = await page.getByTestId("device-code").inputValue();
  const [address, token] = code.split("#");
  // Without this Playwright adds the cookies of this project's ADMIN.
  const storageState = LOGGED_OUT_STATE;
  const api = await playwright.request.newContext({
    baseURL: address,
    storageState,
    extraHTTPHeaders: { Authorization: `Bearer ${token}` },
  });
  /** Uploads go elsewhere, so they never carry the token. */
  const plain = await playwright.request.newContext({ storageState });
  return { api, plain };
}

const draft = (type: "ALBUM" | "VIDEO", name: string) => ({
  importId: randomUUID(),
  type,
  name,
  ageRating: "AGE_18",
  rightsNote: "Original work by the owner",
});

async function post(api: APIRequestContext, path: string, data: object) {
  const response = await api.post(`/api/import/${path}`, { data });
  expect(response.status(), await response.text()).toBe(200);
  return response.json();
}

const untilReady = (api: APIRequestContext, id: string) =>
  expect
    .poll(async () => (await api.get(`/api/import/titles/${id}`)).json(), {
      timeout: READY_TIMEOUT_MS,
    })
    .toEqual({ state: "ready" });

test("an album stays with the owner until the mark is taken off", async ({
  page,
  browser,
  playwright,
  baseURL,
}, testInfo) => {
  const name = `E2E Sent Album ${testInfo.retry}`;
  const slug = `e2e-sent-album-${testInfo.retry}`;
  const { api, plain } = await connect(page, playwright, "E2E album");

  const { id } = await post(api, "titles", draft("ALBUM", name));
  const photo = readFileSync(`${FIXTURES_DIR}/1.png`);
  const { uploads } = await post(api, `titles/${id}/upload`, {
    files: [1, 2].map((n) => ({
      name: `${n}.png`,
      size: photo.length,
      type: "image/png",
    })),
  });
  for (const { url, headers } of uploads) {
    const sent = await plain.put(url, { data: photo, headers });
    expect(sent.status()).toBe(200);
  }
  await post(api, `titles/${id}/finish`, {
    keys: uploads.map(({ key }: { key: string }) => key),
  });
  await untilReady(api, id);

  // The owner looks at it before deciding.
  await page.goto(`/admin/titles/${id}`);
  await expect(shown(page, admin.ownerOnly.badge)).toBeVisible();
  const publish = page.getByRole("button", {
    name: admin.publish,
    exact: true,
  });
  await expect(publish).toHaveCount(0);
  const thumb = page.getByTestId("photo-tile").first().locator("img");
  await expect(thumb).toHaveAttribute("src", /^\/admin\/images\/albums\//);

  // Full screen on the edit page: private images, and only private albums.
  const { review } = admin.photos;
  await page
    .getByTestId("photo-tile")
    .first()
    .getByRole("link", { name: admin.photos.open })
    .click();
  const large = page.locator(".yarl__slide_current img");
  await expect(large).toHaveAttribute(
    "src",
    /^\/admin\/images\/albums\/.+\/large\.webp$/,
  );
  await expect(large).toHaveJSProperty("naturalWidth", 1100);
  await page.getByRole("button", { name: review.move }).click();
  const choices = page.getByRole("dialog", { name: review.choose });
  await expect(choices.getByText(review.onlyMeHint)).toBeVisible();
  await expect(choices.getByText(admin.status.PUBLISHED)).toHaveCount(0);
  await choices.getByRole("button", { name: review.cancel }).click();
  await page.keyboard.press("Escape");
  await expect(large).toHaveCount(0);

  await page.getByRole("link", { name: admin.photos.preview }).click();
  const list = page.getByRole("list", { name: messages.album.photos });
  await expect(list.getByRole("listitem")).toHaveCount(2);
  await page
    .getByRole("link", { name: `${messages.album.photo} 1`, exact: true })
    .click();
  const image = page.getByRole("img", {
    name: `${name}, ${messages.album.photo} 1`,
  });
  await expect(image).toHaveAttribute(
    "src",
    /^\/admin\/images\/albums\/.+\/large\.webp$/,
  );
  await expect
    .poll(() => image.evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBeGreaterThan(0);
  const address = (await image.getAttribute("src"))!;

  // Nobody else gets the title or the picture, whatever address they try.
  const reader = await browser.newContext({ storageState: READER_STATE });
  expect((await reader.request.get(address)).status()).toBe(403);
  const key = address.replace("/admin/images/", "");
  const elsewhere = await reader.request.get(`/dev-storage/public/${key}`);
  expect(elsewhere.status()).toBe(404);
  const visitor = await plain.get(`${baseURL}${address}`, { maxRedirects: 0 });
  expect(visitor.status()).toBe(307);
  const readerPage = await reader.newPage();
  await readerPage.goto(`/titles/${slug}`);
  await expect(readerPage.getByText(messages.notFound.title)).toBeVisible();

  // Two steps: take the mark off, then publish.
  await page.goto(`/admin/titles/${id}`);
  page.once("dialog", (dialog) => void dialog.accept());
  await page.getByRole("button", { name: admin.ownerOnly.release }).click();
  await expect(shown(page, admin.ownerOnly.badge)).toHaveCount(0);
  await publish.click();
  await expect(
    page.getByRole("button", { name: admin.unpublish }),
  ).toBeVisible();

  await readerPage.goto(`/titles/${slug}`);
  const photos = readerPage
    .getByRole("list", { name: messages.album.photos })
    .locator("img");
  await expect(photos).toHaveCount(2);
  await expect(photos.first()).toHaveAttribute(
    "src",
    /\/dev-storage\/public\/albums\//,
  );
  expect(
    (await reader.request.get(`/admin/titles/${id}/preview`)).status(),
  ).toBe(403);

  // From here on it is out of the app's reach.
  expect((await api.get(`/api/import/titles/${id}`)).status()).toBe(404);
  await reader.close();
});

test("a video arrives in pieces and its cover stays private", async ({
  page,
  playwright,
}, testInfo) => {
  const { api, plain } = await connect(page, playwright, "E2E video");
  const name = `E2E Sent Video ${testInfo.retry}`;
  const { id } = await post(api, "titles", draft("VIDEO", name));
  const { endpoint, headers } = await post(api, `titles/${id}/upload`, {});

  const file = readFileSync(`${FIXTURES_DIR}/clip.mp4`);
  const tus = { ...headers, "Tus-Resumable": "1.0.0" };
  const started = await plain.post(endpoint, {
    headers: { ...tus, "Upload-Length": String(file.length) },
  });
  expect(started.status()).toBe(201);
  const upload = new URL(started.headers()["location"]!, endpoint).toString();
  const middle = Math.floor(file.length / 2);
  for (const [from, to] of [
    [0, middle],
    [middle, file.length],
  ] as const) {
    const sent = await plain.patch(upload, {
      headers: {
        ...tus,
        "Upload-Offset": String(from),
        "Content-Type": "application/offset+octet-stream",
      },
      data: file.subarray(from, to),
    });
    expect(sent.status()).toBe(204);
  }
  await post(api, `titles/${id}/finish`, {});
  await untilReady(api, id);

  await expect(async () => {
    await page.goto(`/admin/titles/${id}`);
    await expect(
      page.getByRole("img", { name: admin.cover.alt }),
    ).toHaveAttribute("src", /^\/admin\/images\/covers\//, { timeout: 1000 });
  }).toPass({ timeout: READY_TIMEOUT_MS });
  await expect(page.locator("iframe")).toBeVisible();

  // The library shows the cover too, and must not look for it in public.
  await page.goto("/admin");
  const row = page.getByRole("listitem").filter({ hasText: name });
  await expect(row.getByText(admin.ownerOnly.badge)).toBeVisible();
  const cover = row.locator("img");
  await expect(cover).toHaveAttribute("src", /^\/admin\/images\/covers\//);
  await expect
    .poll(() => cover.evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBeGreaterThan(0);
});

test("a revoked code stops working", async ({ page, playwright }) => {
  const { api } = await connect(page, playwright, "E2E revoked");
  expect((await api.get("/api/import/options")).status()).toBe(200);
  page.once("dialog", (dialog) => void dialog.accept());
  await page
    .getByRole("listitem")
    .filter({ hasText: "E2E revoked" })
    .first()
    .getByRole("button", { name: admin.devicesPage.revoke })
    .click();
  await expect
    .poll(async () => (await api.get("/api/import/options")).status())
    .toBe(401);
});
