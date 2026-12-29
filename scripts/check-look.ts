/**
 * Looks at the site the way a test cannot: pictures of every page at three
 * widths, the contrast of text over very bright covers, and how evenly the pages
 * scroll on a slow processor. Needs a running development server with drawn
 * covers (`scripts/draw-covers.ts`) and the accounts of `e2e/prepare-database.ts`.
 *
 *   pnpm exec tsx scripts/check-look.ts http://localhost:3300 <folder>
 */
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { chromium, type Browser, type Page } from "@playwright/test";
import sharp from "sharp";
import { readE2eAccounts } from "../e2e/support/accounts";
import { toLight } from "../src/lib/cover-light";
import { luminance, type Rgb } from "../src/lib/oklab";
import { messages } from "../src/messages/en";

const WIDTHS = [
  { name: "360", width: 360, height: 780 },
  { name: "768", width: 768, height: 1024 },
  { name: "1280", width: 1280, height: 800 },
];
const PAGES = {
  home: "/",
  browse: "/browse",
  videos: "/videos",
  albums: "/albums",
  search: "/search?q=lantern",
  comic: "/titles/the-last-lighthouse-keeper",
  video: "/titles/behind-the-pages",
  album: "/titles/harbor-at-first-light",
  reader: "/titles/lantern-street/chapters/2",
  account: "/account",
} as const;
const TOP_BAR = ".site-header :is(nav a, a:first-child)";
/** Pages with text on a cover or on its light, and that text. */
const ON_COVER = [
  ["home", `.hero-slide :is(h1, h2, p), [data-card] p, ${TOP_BAR}`],
  ["comic", `article header :is(h1, p, p > span), ${TOP_BAR}`],
  ["album", `article header :is(h1, p), ${TOP_BAR}`],
  ["video", `article :is(h1, p, .tabular-nums), ${TOP_BAR}`],
] as const;
/** The brightest covers there can be: the picture and the light it gives. */
const BRIGHT = { white: "#ffffff", yellow: "#ffe600" } as const;
const MIN_CONTRAST = 4.5;
const SETTLE_MS = 1500;
const SLOWDOWN = 4;
const SCROLL_STEP_PX = 14;
const SCROLL_TO_PX = 1400;

const [base = "http://localhost:3300", out = "look"] = process.argv.slice(2);

async function signIn(browser: Browser) {
  const { email, password } = readE2eAccounts().reader;
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(`${base}/login`, { waitUntil: "networkidle" });
  await page.getByLabel(messages.auth.email).fill(email);
  await page.getByLabel(messages.auth.password, { exact: true }).fill(password);
  await page.getByRole("button", { name: messages.auth.submit }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"));
  const state = await context.storageState();
  await context.close();
  return state;
}

/** The text with the lowest contrast against what is really behind it. */
async function lowestContrast(page: Page, selector: string) {
  const texts = await page.locator(selector).evaluateAll((elements) => {
    const canvas = document.createElement("canvas").getContext("2d", {
      willReadFrequently: true,
    })!;
    return elements.flatMap((element) => {
      const range = document.createRange();
      range.selectNodeContents(element);
      const { x, y, width, height } = range.getBoundingClientRect();
      const middle = document.elementFromPoint(x + width / 2, y + height / 2);
      // Off the screen, or under the bottom bar.
      if (y < 0 || y + height > innerHeight || !element.contains(middle)) {
        return [];
      }
      canvas.clearRect(0, 0, 1, 1);
      canvas.fillStyle = getComputedStyle(element).color;
      canvas.fillRect(0, 0, 1, 1);
      const color = [...canvas.getImageData(0, 0, 1, 1).data];
      const text = element.textContent!.trim().slice(0, 40);
      return [{ x, y, width, height, color, text }];
    });
  });
  // The same picture without its text.
  const style = await page.addStyleTag({
    content: "* { color: transparent !important } svg { opacity: 0 }",
  });
  const picture = sharp(await page.screenshot());
  await style.evaluate((element) => (element as Element).remove());
  const ratios = await Promise.all(
    texts.map(async ({ x, y, width, height, color, text }) => {
      const { data, info } = await picture
        .clone()
        .extract({
          left: Math.floor(x),
          top: Math.floor(y),
          width: Math.max(1, Math.floor(width)),
          height: Math.max(1, Math.floor(height)),
        })
        .removeAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });
      let lightest: Rgb = [0, 0, 0];
      for (let i = 0; i < data.length; i += info.channels) {
        const pixel: Rgb = [data[i]!, data[i + 1]!, data[i + 2]!];
        if (luminance(pixel) > luminance(lightest)) lightest = pixel;
      }
      const alpha = color[3]! / 255;
      const mix = (i: 0 | 1 | 2) =>
        color[i]! * alpha + lightest[i] * (1 - alpha);
      const seen: Rgb = [mix(0), mix(1), mix(2)];
      const ratio = (luminance(seen) + 0.05) / (luminance(lightest) + 0.05);
      return { text, ratio };
    }),
  );
  return ratios.sort((a, b) => a.ratio - b.ratio)[0];
}

async function main() {
  mkdirSync(out, { recursive: true });
  const browser = await chromium.launch();
  const storageState = await signIn(browser);
  let enough = true;
  await Promise.all(
    WIDTHS.map(async ({ name, width, height }) => {
      const context = await browser.newContext({
        storageState,
        viewport: { width, height },
      });
      const page = await context.newPage();
      for (const [key, path] of Object.entries(PAGES)) {
        await page.goto(base + path);
        await page.waitForTimeout(SETTLE_MS);
        await page.screenshot({ path: join(out, `${key}-${name}.png`) });
      }
      for (const [colour, hex] of Object.entries(BRIGHT)) {
        const body = await sharp({
          create: { width: 60, height: 90, channels: 3, background: hex },
        })
          .webp()
          .toBuffer();
        await page.unroute("**/covers/**");
        await page.route("**/covers/**", (route) =>
          route.fulfill({ contentType: "image/webp", body }),
        );
        for (const [key, selector] of ON_COVER) {
          await page.goto(base + PAGES[key]);
          const light = toLight(hex);
          await page.addStyleTag({
            content: `.cover-light { --light-1: ${light} !important; --light-2: ${light} !important; --light-3: ${light} !important }`,
          });
          await page.waitForTimeout(SETTLE_MS);
          await page.screenshot({
            path: join(out, `${colour}-${key}-${name}.png`),
          });
          const lowest = await lowestContrast(page, selector);
          if (!lowest) throw new Error(`No text found on ${key} at ${name}`);
          enough &&= lowest.ratio >= MIN_CONTRAST;
          console.log(
            `${key} ${name}: ${lowest.ratio.toFixed(1)} : 1 on a ${colour} cover, "${lowest.text}"`,
          );
        }
      }
      await context.close();
    }),
  );
  console.log(enough ? "Contrast: enough" : `Contrast: below ${MIN_CONTRAST}`);

  // Alone, so that nothing else slows the browser down.
  const context = await browser.newContext({
    storageState,
    viewport: { width: 390, height: 780 },
    isMobile: true,
    hasTouch: true,
  });
  const page = await context.newPage();
  // tsx wraps named functions in a helper that the page does not have.
  await page.addInitScript("globalThis.__name = (value) => value");
  const session = await context.newCDPSession(page);
  for (const key of ["home", "browse", "comic"] as const) {
    await session.send("Emulation.setCPUThrottlingRate", { rate: 1 });
    await page.goto(base + PAGES[key]);
    await page.waitForTimeout(SETTLE_MS);
    await session.send("Emulation.setCPUThrottlingRate", { rate: SLOWDOWN });
    const frames = await page.evaluate(
      ([step, end]) =>
        new Promise<number[]>((done) => {
          const times: number[] = [];
          let last = performance.now();
          let y = 0;
          const next = (now: number) => {
            times.push(now - last);
            last = now;
            y += step!;
            scrollTo({ top: y, behavior: "instant" });
            if (y < end!) requestAnimationFrame(next);
            // The first frames still belong to the page load.
            else done(times.slice(2).sort((a, b) => a - b));
          };
          requestAnimationFrame(next);
        }),
      [SCROLL_STEP_PX, SCROLL_TO_PX],
    );
    const at = (part: number) => frames[Math.floor(frames.length * part)]!;
    console.log(
      `${key}: half of the frames within ${at(0.5).toFixed(1)} ms, 95% within ${at(0.95).toFixed(1)} ms, longest ${frames.at(-1)!.toFixed(1)} ms`,
    );
  }
  await browser.close();
  if (!enough) process.exitCode = 1;
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
